const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const store = require("../config/store");
const redis = require("../config/redis");
const { getIO } = require("../config/socket");
const authenticate = require("../middleware/auth.middleware");
const authService = require("../modules/auth/auth.service");
const notifService = require("../modules/notifications/notification.service");
const User = require("../modules/users/user.model");
const Block = require("../modules/users/block.model");
const Restrict = require("../modules/users/restrict.model");
const Follow = require("../modules/follows/follow.model");
const FollowRequest = require("../modules/follows/follow-request.model");
const CloseFriend = require("../modules/stories/close-friend.model");
const Post = require("../modules/posts/post.model");
const Bookmark = require("../modules/bookmarks/bookmark.model");

router.use(authenticate);

const isDbReady = () => mongoose.connection.readyState === 1;

const buildMongoSettingsPayload = async (userId, currentSessionId) => {
  const userDoc = await User.findById(userId)
    .select(
      "_id username email fullName avatar cover bio website location pronouns phone birthDate isPrivate twoFactorAuth emailVerified privacySettings notificationChannels appearanceSettings accessibilitySettings languageSettings contentSettings followersCount followingCount createdAt"
    )
    .populate("contentSettings.mutedAccounts", "username fullName avatar")
    .lean();

  if (!userDoc) return null;

  const [liveSessions, blocks, restricts, closeFriendsDocs, notifPrefs] = await Promise.all([
    authService.getActiveSessions(userId, currentSessionId).catch(() => []),
    Block.find({ blockerId: userId })
      .sort({ createdAt: -1 })
      .populate("blockedId", "username fullName avatar")
      .lean()
      .catch(() => []),
    Restrict.find({ restricterId: userId })
      .sort({ createdAt: -1 })
      .populate("restrictedId", "username fullName avatar")
      .lean()
      .catch(() => []),
    CloseFriend.find({ ownerId: userId })
      .populate("friendId", "username fullName avatar bio")
      .lean()
      .catch(() => []),
    notifService.getNotifPrefs(userId).catch(() => ({})),
  ]);

  const blockedUsers = blocks
    .filter((b) => b.blockedId)
    .map((b) => ({
      id: b.blockedId._id.toString(),
      username: b.blockedId.username,
      name: b.blockedId.fullName || b.blockedId.username,
      avatar: b.blockedId.avatar || "/default-avatar.svg",
      blockedAt: b.createdAt,
    }));

  const restrictedUsers = restricts
    .filter((r) => r.restrictedId)
    .map((r) => ({
      id: r.restrictedId._id.toString(),
      username: r.restrictedId.username,
      name: r.restrictedId.fullName || r.restrictedId.username,
      avatar: r.restrictedId.avatar || "/default-avatar.svg",
      restrictedAt: r.createdAt,
    }));

  const closeFriends = closeFriendsDocs
    .filter((cf) => cf.friendId)
    .map((cf) => ({
      id: cf.friendId._id.toString(),
      name: cf.friendId.fullName || cf.friendId.username,
      handle: cf.friendId.username,
      role: cf.friendId.bio ? cf.friendId.bio.slice(0, 32) : "Close Friend",
      avatar: cf.friendId.avatar || "/default-avatar.svg",
      active: true,
    }));

  const ps = userDoc.privacySettings || {};
  const nc = userDoc.notificationChannels || {};
  const app = userDoc.appearanceSettings || {};
  const acc = userDoc.accessibilitySettings || {};
  const lang = userDoc.languageSettings || {};
  const cs = userDoc.contentSettings || {};

  const mutedAccounts = (Array.isArray(cs.mutedAccounts) ? cs.mutedAccounts : [])
    .filter((u) => u && u._id)
    .map((u) => ({
      id: u._id.toString(),
      username: u.username,
      name: u.fullName || u.username,
      avatar: u.avatar || "/default-avatar.svg",
    }));

  const settings = {
    account: {
      email: userDoc.email || "",
      phone: userDoc.phone || "",
      birthDate: userDoc.birthDate || "",
      twoFactorAuth: Boolean(userDoc.twoFactorAuth),
      sessions: liveSessions,
    },
    profile: {
      displayName: userDoc.fullName || userDoc.username,
      username: userDoc.username,
      bio: userDoc.bio || "",
      website: userDoc.website || "",
      location: userDoc.location || "",
      pronouns: userDoc.pronouns || "",
      avatar: userDoc.avatar || "/default-avatar.svg",
      cover: userDoc.cover || "",
      showVerifiedBadge: ps.showVerifiedBadge !== false,
      showFollowerCount: ps.showFollowerCount !== false,
      showStudioSound: ps.showStudioSound !== false,
    },
    privacy: {
      privateAccount: Boolean(userDoc.isPrivate),
      storyReplies: ps.storyReplies !== false,
      activeStatus: ps.activeStatus !== false,
      readReceipts: ps.readReceipts !== false,
      typingIndicators: ps.typingIndicators !== false,
      allowMessagesFrom: ps.allowMessagesFrom || "everyone",
      allowGroupInvites: ps.allowGroupInvites || "everyone",
      allowTagging: ps.allowTagging || "everyone",
      allowMentions: ps.allowMentions || "everyone",
      blockedUsers,
      restrictedUsers,
    },
    notifications: {
      pushNotifications: nc.pushNotifications !== false,
      emailNotifications: Boolean(nc.emailNotifications),
      storyNotifications: nc.storyNotifications !== false,
      peerSignals: Boolean(nc.peerSignals),
      quietHoursEnabled: Boolean(nc.quietHoursEnabled),
      quietHoursStart: nc.quietHoursStart || "22:00",
      quietHoursEnd: nc.quietHoursEnd || "07:00",
      notificationSound: nc.notificationSound !== false,
      hidePreviewContent: Boolean(nc.hidePreviewContent),
      showUnreadBadge: nc.showUnreadBadge !== false,
      newFollowers: notifPrefs.newFollowers !== false,
      followRequests: notifPrefs.followRequests !== false,
      postLikes: notifPrefs.postLikes !== false,
      comments: notifPrefs.comments !== false,
      mentions: notifPrefs.mentions !== false,
      messages: notifPrefs.messages !== false,
      messageRequests: notifPrefs.messageRequests !== false,
    },
    appearance: {
      theme: app.theme || "light",
      accentColor: app.accentColor || "coral",
      fontSize: app.fontSize || "standard",
      density: app.density || "comfortable",
      highContrastBorders: Boolean(app.highContrastBorders),
      reduceAnimations: Boolean(app.reduceAnimations),
    },
    accessibility: {
      largerText: Boolean(acc.largerText),
      reducedMotion: Boolean(acc.reducedMotion),
      highContrast: Boolean(acc.highContrast),
      screenReaderHints: acc.screenReaderHints !== false,
      alwaysShowCaptions: acc.alwaysShowCaptions !== false,
      keyboardShortcuts: acc.keyboardShortcuts !== false,
    },
    language: {
      language: lang.language || "en",
      dateFormat: lang.dateFormat || "auto",
      timeFormat: lang.timeFormat || "12h",
    },
    content: {
      feedQuality: cs.feedQuality || "lossless",
      defaultFeed: cs.defaultFeed || "for-you",
      hideSuggestedPosts: Boolean(cs.hideSuggestedPosts),
      dataSaverMode: Boolean(cs.dataSaverMode),
      imageQuality: cs.imageQuality || "auto",
      losslessAudio: cs.losslessAudio !== false,
      autoplayMedia: cs.autoplayMedia !== false,
      sensitiveContentFilter: cs.sensitiveContentFilter !== false,
      mutedWords: Array.isArray(cs.mutedWords) ? cs.mutedWords : [],
      preferredTopics: Array.isArray(cs.preferredTopics) ? cs.preferredTopics : [],
      mutedAccounts,
      hiddenPostIds: Array.isArray(cs.hiddenPostIds) ? cs.hiddenPostIds.map((id) => id.toString()) : [],
    },
    closeFriends,
  };

  const user = {
    id: userDoc._id.toString(),
    username: userDoc.username,
    email: userDoc.email,
    name: userDoc.fullName || userDoc.username,
    avatar: userDoc.avatar || "/default-avatar.svg",
    cover: userDoc.cover || "",
    bio: userDoc.bio || "",
    website: userDoc.website || "",
    location: userDoc.location || "",
    pronouns: userDoc.pronouns || "",
    isPrivate: Boolean(userDoc.isPrivate),
    emailVerified: Boolean(userDoc.emailVerified),
  };

  return { settings, user };
};

// GET /api/v1/settings -> Full settings document isolated per user
router.get("/", async (req, res) => {
  try {
    const userId = req.user.id;
    if (isDbReady() && mongoose.isValidObjectId(userId)) {
      const payload = await buildMongoSettingsPayload(userId, req.user.sessionId);
      if (payload) {
        return res.json({ success: true, ...payload });
      }
    }

    const settings = store.getUserSettings(userId);
    const user = store.findUser(userId);
    const liveSessions = await authService
      .getActiveSessions(userId, req.user.sessionId)
      .catch(() => null);
    if (Array.isArray(liveSessions) && settings?.account) {
      settings.account.sessions = liveSessions;
    }
    res.json({ success: true, settings, user });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PATCH /api/v1/settings -> Update general settings
router.patch("/", async (req, res) => {
  try {
    const userId = req.user.id;
    const body = req.body || {};

    if (isDbReady() && mongoose.isValidObjectId(userId)) {
      const currentUser = await User.findById(userId).select("username email isPrivate").lean();
      if (!currentUser) {
        return res.status(404).json({ success: false, message: "Account not found" });
      }

      const $set = {};

      if (body.account) {
        if (body.account.email !== undefined) {
          const cleanEmail = String(body.account.email).toLowerCase().trim();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 254) {
            return res.status(400).json({ success: false, message: "Please enter a valid email address" });
          }
          const existingEmail = await User.findOne({ email: cleanEmail, _id: { $ne: userId } }).select("_id").lean();
          if (existingEmail) {
            return res.status(409).json({ success: false, message: "Email is already registered to another account" });
          }
          $set.email = cleanEmail;
        }
        if (body.account.phone !== undefined) {
          $set.phone = String(body.account.phone).trim().slice(0, 30);
        }
        if (body.account.birthDate !== undefined) {
          $set.birthDate = String(body.account.birthDate).trim().slice(0, 30);
        }
        if (body.account.twoFactorAuth !== undefined) {
          $set.twoFactorAuth = Boolean(body.account.twoFactorAuth);
        }
      }

      if (body.privacy) {
        if (body.privacy.privateAccount !== undefined) {
          $set.isPrivate = Boolean(body.privacy.privateAccount);
        }
        for (const k of ["storyReplies", "activeStatus", "readReceipts", "typingIndicators", "showFollowerCount", "showVerifiedBadge", "showStudioSound"]) {
          if (body.privacy[k] !== undefined) {
            $set[`privacySettings.${k}`] = Boolean(body.privacy[k]);
          }
        }
        for (const k of ["allowMessagesFrom", "allowGroupInvites", "allowTagging", "allowMentions"]) {
          if (body.privacy[k] !== undefined && ["everyone", "followers", "nobody"].includes(body.privacy[k])) {
            $set[`privacySettings.${k}`] = body.privacy[k];
          }
        }
      }

      if (body.notifications) {
        const prefUpdates = {};
        for (const k of ["newFollowers", "followRequests", "postLikes", "comments", "mentions", "messages", "messageRequests", "storyNotifications"]) {
          if (body.notifications[k] !== undefined) {
            prefUpdates[k] = Boolean(body.notifications[k]);
          }
        }
        if (Object.keys(prefUpdates).length > 0) {
          await notifService.updateNotifPrefs(userId, prefUpdates).catch(() => {});
        }
        for (const k of ["pushNotifications", "emailNotifications", "storyNotifications", "peerSignals", "quietHoursEnabled", "notificationSound", "hidePreviewContent", "showUnreadBadge"]) {
          if (body.notifications[k] !== undefined) {
            $set[`notificationChannels.${k}`] = Boolean(body.notifications[k]);
          }
        }
        for (const k of ["quietHoursStart", "quietHoursEnd"]) {
          if (body.notifications[k] !== undefined) {
            const val = String(body.notifications[k]).trim();
            if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(val)) {
              return res.status(400).json({ success: false, message: `Invalid time format for ${k}; expected HH:MM` });
            }
            $set[`notificationChannels.${k}`] = val;
          }
        }
      }

      if (body.appearance) {
        if (body.appearance.theme !== undefined) {
          const val = String(body.appearance.theme);
          if (!["light", "dark", "system", "editorial", "warm", "monochrome"].includes(val)) {
            return res.status(400).json({ success: false, message: "Invalid theme value" });
          }
          $set["appearanceSettings.theme"] = val;
        }
        if (body.appearance.accentColor !== undefined) {
          const val = String(body.appearance.accentColor);
          if (!["coral", "indigo", "emerald", "amber", "slate"].includes(val)) {
            return res.status(400).json({ success: false, message: "Invalid accent color" });
          }
          $set["appearanceSettings.accentColor"] = val;
        }
        if (body.appearance.fontSize !== undefined) {
          const val = String(body.appearance.fontSize);
          if (!["compact", "standard", "large", "xl"].includes(val)) {
            return res.status(400).json({ success: false, message: "Invalid font size" });
          }
          $set["appearanceSettings.fontSize"] = val;
        }
        if (body.appearance.density !== undefined) {
          const val = String(body.appearance.density);
          if (!["comfortable", "compact"].includes(val)) {
            return res.status(400).json({ success: false, message: "Invalid density value" });
          }
          $set["appearanceSettings.density"] = val;
        }
        if (body.appearance.highContrastBorders !== undefined) $set["appearanceSettings.highContrastBorders"] = Boolean(body.appearance.highContrastBorders);
        if (body.appearance.reduceAnimations !== undefined) $set["appearanceSettings.reduceAnimations"] = Boolean(body.appearance.reduceAnimations);
      }

      if (body.accessibility) {
        for (const k of ["largerText", "reducedMotion", "highContrast", "screenReaderHints", "alwaysShowCaptions", "keyboardShortcuts"]) {
          if (body.accessibility[k] !== undefined) {
            $set[`accessibilitySettings.${k}`] = Boolean(body.accessibility[k]);
          }
        }
      }

      if (body.language) {
        if (body.language.language !== undefined) {
          const val = String(body.language.language);
          if (!["en", "es", "fr", "de", "ja"].includes(val)) {
            return res.status(400).json({ success: false, message: "Unsupported language" });
          }
          $set["languageSettings.language"] = val;
        }
        if (body.language.dateFormat !== undefined) {
          const val = String(body.language.dateFormat);
          if (!["auto", "MM/DD/YYYY", "DD/MM/YYYY", "YYYY-MM-DD"].includes(val)) {
            return res.status(400).json({ success: false, message: "Invalid date format" });
          }
          $set["languageSettings.dateFormat"] = val;
        }
        if (body.language.timeFormat !== undefined) {
          const val = String(body.language.timeFormat);
          if (!["12h", "24h"].includes(val)) {
            return res.status(400).json({ success: false, message: "Invalid time format" });
          }
          $set["languageSettings.timeFormat"] = val;
        }
      }

      if (body.content) {
        if (body.content.feedQuality !== undefined) $set["contentSettings.feedQuality"] = String(body.content.feedQuality);
        if (body.content.defaultFeed !== undefined) {
          const val = String(body.content.defaultFeed);
          if (!["for-you", "following", "chronological"].includes(val)) {
            return res.status(400).json({ success: false, message: "Invalid default feed" });
          }
          $set["contentSettings.defaultFeed"] = val;
        }
        if (body.content.imageQuality !== undefined) {
          const val = String(body.content.imageQuality);
          if (!["auto", "high", "data-saver"].includes(val)) {
            return res.status(400).json({ success: false, message: "Invalid image quality" });
          }
          $set["contentSettings.imageQuality"] = val;
        }
        if (body.content.hideSuggestedPosts !== undefined) $set["contentSettings.hideSuggestedPosts"] = Boolean(body.content.hideSuggestedPosts);
        if (body.content.dataSaverMode !== undefined) $set["contentSettings.dataSaverMode"] = Boolean(body.content.dataSaverMode);
        if (body.content.losslessAudio !== undefined) $set["contentSettings.losslessAudio"] = Boolean(body.content.losslessAudio);
        if (body.content.autoplayMedia !== undefined) $set["contentSettings.autoplayMedia"] = Boolean(body.content.autoplayMedia);
        if (body.content.sensitiveContentFilter !== undefined) $set["contentSettings.sensitiveContentFilter"] = Boolean(body.content.sensitiveContentFilter);
        if (Array.isArray(body.content.mutedWords)) {
          $set["contentSettings.mutedWords"] = body.content.mutedWords.map((w) => String(w).trim().toLowerCase()).filter(Boolean).slice(0, 100);
        }
        if (Array.isArray(body.content.preferredTopics)) {
          $set["contentSettings.preferredTopics"] = body.content.preferredTopics.map((t) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 30);
        }
      }

      if (Object.keys($set).length > 0) {
        await User.findByIdAndUpdate(userId, { $set }, { runValidators: true });
      }

      if (currentUser.isPrivate && $set.isPrivate === false) {
        const pendingReqs = await FollowRequest.find({ targetId: userId, status: "pending" }).lean();
        if (pendingReqs.length > 0) {
          await Follow.bulkWrite(
            pendingReqs.map((r) => ({
              updateOne: {
                filter: { followerId: r.requesterId, followingId: userId },
                update: { $setOnInsert: { followerId: r.requesterId, followingId: userId } },
                upsert: true,
              },
            }))
          );
          await FollowRequest.deleteMany({ targetId: userId, status: "pending" });
          const followersCount = await Follow.countDocuments({ followingId: userId });
          await User.findByIdAndUpdate(userId, { $set: { followersCount } });
        }
      }

      await redis.del(`profile:${currentUser.username.toLowerCase()}`).catch(() => {});
      store.updateUserSettings(userId, body);

      const payload = await buildMongoSettingsPayload(userId, req.user.sessionId);
      try {
        const io = getIO();
        if (io) io.to(`user:${userId}`).emit("settings:updated", { userId, settings: payload.settings });
      } catch {}

      return res.json({
        success: true,
        message: "Settings updated successfully",
        settings: payload.settings,
      });
    }

    const updated = store.updateUserSettings(userId, req.body);
    try {
      const io = getIO();
      if (io) io.to(`user:${userId}`).emit("settings:updated", { userId, settings: updated });
    } catch {}
    res.json({
      success: true,
      message: "Settings updated successfully",
      settings: updated,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/v1/settings/avatar -> Immediately update or reset profile photo
router.post("/avatar", async (req, res) => {
  try {
    const userId = req.user.id;
    const avatar = req.body.avatar || req.body.avatarUrl;
    const result = store.updateAvatar(userId, avatar);
    if (isDbReady() && mongoose.isValidObjectId(userId)) {
      const updatedUser = await User.findByIdAndUpdate(
        userId,
        { $set: { avatar: result.avatar } },
        { returnDocument: "after" }
      ).select("username fullName avatar").lean();
      if (updatedUser) {
        await redis.del(`profile:${updatedUser.username.toLowerCase()}`).catch(() => {});
      }
    }
    try {
      const io = getIO();
      if (io) {
        io.to(`user:${userId}`).emit("user:updated", {
          username: result.user.username,
          user: result.user,
        });
      }
    } catch {}
    res.json({
      success: true,
      message: avatar === "reset" ? "Profile photo reset to default" : "Profile photo updated successfully",
      avatar: result.avatar,
      user: result.user,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PATCH /api/v1/settings/profile -> Update profile settings (syncs with MongoDB User)
router.patch("/profile", async (req, res) => {
  try {
    const userId = req.user.id;
    const body = req.body || {};

    if (isDbReady() && mongoose.isValidObjectId(userId)) {
      const prev = await User.findById(userId).select("username").lean();
      if (!prev) {
        return res.status(404).json({ success: false, message: "Account not found" });
      }
      const $set = {};
      if (body.username !== undefined) {
        const cleanUsername = String(body.username).toLowerCase().trim();
        if (!/^[a-z0-9_]{3,30}$/.test(cleanUsername)) {
          return res.status(400).json({ success: false, message: "Username must be 3-30 lowercase letters, numbers, or underscores" });
        }
        const conflict = await User.findOne({ username: cleanUsername, _id: { $ne: userId } }).select("_id").lean();
        if (conflict) {
          return res.status(409).json({ success: false, message: "Username is already taken" });
        }
        $set.username = cleanUsername;
      }
      if (body.displayName !== undefined || body.fullName !== undefined || body.name !== undefined) {
        $set.fullName = String(body.displayName ?? body.fullName ?? body.name).trim().slice(0, 60);
      }
      for (const field of ["bio", "website", "location", "pronouns", "avatar", "cover"]) {
        if (body[field] !== undefined) $set[field] = String(body[field]).trim();
      }
      for (const flag of ["showVerifiedBadge", "showFollowerCount", "showStudioSound"]) {
        if (body[flag] !== undefined) $set[`privacySettings.${flag}`] = Boolean(body[flag]);
      }

      const updatedDoc = await User.findByIdAndUpdate(userId, { $set }, { returnDocument: "after", runValidators: true }).lean();
      await Promise.all([
        redis.del(`profile:${prev.username.toLowerCase()}`),
        redis.del(`profile:${updatedDoc.username.toLowerCase()}`),
      ]).catch(() => {});
    }

    const result = store.updateProfileSettings(userId, body);
    const payload = isDbReady() && mongoose.isValidObjectId(userId)
      ? await buildMongoSettingsPayload(userId, req.user.sessionId)
      : null;

    try {
      const io = getIO();
      if (io) {
        io.to(`user:${userId}`).emit("settings:updated", { userId, settings: payload?.settings || result.settings });
        io.to(`user:${userId}`).emit("user:updated", {
          username: payload?.user?.username || result.user.username,
          user: payload?.user || result.user,
        });
      }
    } catch {}

    res.json({
      success: true,
      message: "Profile settings saved successfully",
      settings: payload?.settings || result.settings,
      user: payload?.user || result.user,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/v1/settings/password -> Change password
router.post("/password", async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || typeof newPassword !== "string" || newPassword.length < 8 || newPassword.length > 128) {
      return res.status(400).json({
        success: false,
        message: "A current password and a new password of at least 8 characters are required",
      });
    }
    await authService.changePassword(req.user.id, currentPassword, newPassword, req.user.sessionId);
    res.json({
      success: true,
      message: "Password updated. Other sessions have been revoked.",
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/settings/sessions/:id/revoke -> Revoke active session
router.post("/sessions/:id/revoke", async (req, res) => {
  try {
    const userId = req.user.id;
    await authService.revokeSessionById(userId, req.params.id).catch(() => false);
    store.revokeSession(userId, req.params.id);
    const sessions = await authService.getActiveSessions(userId, req.user.sessionId).catch(() =>
      store.getUserSettings(userId).account?.sessions || []
    );
    res.json({
      success: true,
      message: "Session revoked successfully",
      sessions,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/v1/settings/sessions/revoke-all -> Revoke all other sessions
router.post("/sessions/revoke-all", async (req, res) => {
  try {
    const userId = req.user.id;
    await authService.revokeAllSessions(userId, req.user.sessionId).catch(() => 0);
    store.revokeAllOtherSessions(userId);
    const sessions = await authService.getActiveSessions(userId, req.user.sessionId).catch(() =>
      store.getUserSettings(userId).account?.sessions || []
    );
    res.json({
      success: true,
      message: "All other sessions terminated",
      sessions,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/v1/settings/close-friends/:id/toggle -> Toggle close friend active state
router.post("/close-friends/:id/toggle", async (req, res) => {
  try {
    const userId = req.user.id;
    if (isDbReady() && mongoose.isValidObjectId(userId) && mongoose.isValidObjectId(req.params.id)) {
      const existing = await CloseFriend.findOne({ ownerId: userId, friendId: req.params.id });
      if (existing) {
        await CloseFriend.deleteOne({ _id: existing._id });
      } else {
        await CloseFriend.create({ ownerId: userId, friendId: req.params.id });
      }
      const payload = await buildMongoSettingsPayload(userId, req.user.sessionId);
      return res.json({
        success: true,
        closeFriends: payload?.settings?.closeFriends || [],
      });
    }

    const friend = store.toggleCloseFriend(userId, req.params.id);
    if (!friend) {
      return res.status(404).json({ success: false, message: "Friend not found" });
    }
    const settings = store.getUserSettings(userId);
    res.json({ success: true, friend, closeFriends: settings.closeFriends });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/v1/settings/close-friends -> Add new friend to close friends
router.post("/close-friends", async (req, res) => {
  try {
    const userId = req.user.id;
    const { handle } = req.body || {};
    const cleanHandle = String(handle || "").replace(/^@/, "").toLowerCase().trim();
    if (!cleanHandle) {
      return res.status(400).json({ success: false, message: "Username is required" });
    }
    if (isDbReady() && mongoose.isValidObjectId(userId)) {
      const target = await User.findOne({ username: cleanHandle, isActive: true, deletedAt: null }).select("_id").lean();
      if (!target) {
        return res.status(404).json({ success: false, message: `User @${cleanHandle} not found` });
      }
      if (target._id.toString() === userId.toString()) {
        return res.status(400).json({ success: false, message: "You cannot add yourself" });
      }
      await CloseFriend.updateOne(
        { ownerId: userId, friendId: target._id },
        { $setOnInsert: { ownerId: userId, friendId: target._id } },
        { upsert: true }
      );
      const payload = await buildMongoSettingsPayload(userId, req.user.sessionId);
      return res.status(201).json({
        success: true,
        closeFriends: payload?.settings?.closeFriends || [],
      });
    }

    const friend = store.addCloseFriend(userId, { ...req.body, handle: cleanHandle });
    const settings = store.getUserSettings(userId);
    res.status(201).json({ success: true, friend, closeFriends: settings.closeFriends });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/v1/settings/muted-words -> Add muted keyword/tag
router.post("/muted-words", async (req, res) => {
  try {
    const userId = req.user.id;
    const word = String(req.body?.word || "").trim().toLowerCase();
    if (!word) {
      return res.status(400).json({ success: false, message: "Word is required" });
    }
    if (isDbReady() && mongoose.isValidObjectId(userId)) {
      const updated = await User.findByIdAndUpdate(
        userId,
        { $addToSet: { "contentSettings.mutedWords": word } },
        { returnDocument: "after" }
      ).select("contentSettings.mutedWords").lean();
      store.addMutedWord(userId, word);
      return res.json({
        success: true,
        message: "Muted keyword added",
        mutedWords: updated?.contentSettings?.mutedWords || [],
      });
    }
    const mutedWords = store.addMutedWord(userId, word);
    res.json({ success: true, message: "Muted keyword added", mutedWords });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE /api/v1/settings/muted-words/:word -> Remove muted keyword/tag
router.delete("/muted-words/:word", async (req, res) => {
  try {
    const userId = req.user.id;
    const word = String(req.params.word || "").trim().toLowerCase();
    if (isDbReady() && mongoose.isValidObjectId(userId)) {
      const updated = await User.findByIdAndUpdate(
        userId,
        { $pull: { "contentSettings.mutedWords": word } },
        { returnDocument: "after" }
      ).select("contentSettings.mutedWords").lean();
      store.removeMutedWord(userId, word);
      return res.json({
        success: true,
        message: "Muted keyword removed",
        mutedWords: updated?.contentSettings?.mutedWords || [],
      });
    }
    const mutedWords = store.removeMutedWord(userId, word);
    res.json({ success: true, message: "Muted keyword removed", mutedWords });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/v1/settings/blocked -> Block an account (MongoDB Block model)
router.post("/blocked", async (req, res) => {
  try {
    const userId = req.user.id;
    const cleanUsername = String(req.body?.username || "").replace(/^@/, "").toLowerCase().trim();
    if (!cleanUsername) {
      return res.status(400).json({ success: false, message: "Username is required" });
    }

    if (isDbReady() && mongoose.isValidObjectId(userId)) {
      const target = await User.findOne({ username: cleanUsername, deletedAt: null }).select("_id username").lean();
      if (!target) {
        return res.status(404).json({ success: false, message: `User @${cleanUsername} not found` });
      }
      if (target._id.toString() === userId.toString()) {
        return res.status(400).json({ success: false, message: "You cannot block yourself" });
      }

      await Block.updateOne(
        { blockerId: userId, blockedId: target._id },
        { $setOnInsert: { blockerId: userId, blockedId: target._id } },
        { upsert: true }
      );
      await Promise.all([
        Follow.deleteMany({
          $or: [
            { followerId: userId, followingId: target._id },
            { followerId: target._id, followingId: userId },
          ],
        }),
        FollowRequest.deleteMany({
          $or: [
            { requesterId: userId, targetId: target._id },
            { requesterId: target._id, targetId: userId },
          ],
        }),
      ]);

      const payload = await buildMongoSettingsPayload(userId, req.user.sessionId);
      return res.status(201).json({
        success: true,
        message: `Account @${cleanUsername} blocked`,
        blockedUsers: payload?.settings?.privacy?.blockedUsers || [],
      });
    }

    const blockedUsers = store.addBlockedUser(userId, { ...req.body, username: cleanUsername });
    res.status(201).json({ success: true, message: `Account @${cleanUsername} blocked`, blockedUsers });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/v1/settings/blocked/:id/unblock -> Unblock a user (MongoDB Block model)
router.post("/blocked/:id/unblock", async (req, res) => {
  try {
    const userId = req.user.id;
    const targetId = req.params.id;
    if (isDbReady() && mongoose.isValidObjectId(userId) && mongoose.isValidObjectId(targetId)) {
      await Block.deleteOne({ blockerId: userId, blockedId: targetId });
      const payload = await buildMongoSettingsPayload(userId, req.user.sessionId);
      return res.json({
        success: true,
        message: "User unblocked successfully",
        blockedUsers: payload?.settings?.privacy?.blockedUsers || [],
      });
    }

    const blockedUsers = store.unblockUser(userId, targetId);
    res.json({ success: true, message: "User unblocked successfully", blockedUsers });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/v1/settings/restricted -> Restrict an account
router.post("/restricted", async (req, res) => {
  try {
    const userId = req.user.id;
    const cleanUsername = String(req.body?.username || "").replace(/^@/, "").toLowerCase().trim();
    if (!cleanUsername) {
      return res.status(400).json({ success: false, message: "Username is required" });
    }
    const target = await User.findOne({ username: cleanUsername, deletedAt: null }).select("_id username").lean();
    if (!target) {
      return res.status(404).json({ success: false, message: `User @${cleanUsername} not found` });
    }
    if (target._id.toString() === userId.toString()) {
      return res.status(400).json({ success: false, message: "You cannot restrict yourself" });
    }
    await Restrict.updateOne(
      { restricterId: userId, restrictedId: target._id },
      { $setOnInsert: { restricterId: userId, restrictedId: target._id } },
      { upsert: true }
    );
    const payload = await buildMongoSettingsPayload(userId, req.user.sessionId);
    res.status(201).json({
      success: true,
      message: `Account @${cleanUsername} restricted`,
      restrictedUsers: payload?.settings?.privacy?.restrictedUsers || [],
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/v1/settings/restricted/:id/unrestrict -> Unrestrict a user
router.post("/restricted/:id/unrestrict", async (req, res) => {
  try {
    const userId = req.user.id;
    if (mongoose.isValidObjectId(req.params.id)) {
      await Restrict.deleteOne({ restricterId: userId, restrictedId: req.params.id });
    }
    const payload = await buildMongoSettingsPayload(userId, req.user.sessionId);
    res.json({
      success: true,
      message: "User unrestricted successfully",
      restrictedUsers: payload?.settings?.privacy?.restrictedUsers || [],
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/v1/settings/support -> Submit feedback or support ticket
router.post("/support", (req, res) => {
  try {
    const userId = req.user.id;
    const { subject, category, message, email } = req.body;
    const ticket = store.submitSupportTicket(userId, { subject, category, message, email });
    res.status(201).json({
      success: true,
      message: "Support ticket received. Our team will review it shortly.",
      ticket,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/v1/settings/muted-accounts -> Mute an account
router.post("/muted-accounts", async (req, res) => {
  try {
    const userId = req.user.id;
    const cleanUsername = String(req.body?.username || "").replace(/^@/, "").toLowerCase().trim();
    if (!cleanUsername) {
      return res.status(400).json({ success: false, message: "Username is required" });
    }
    const target = await User.findOne({ username: cleanUsername, deletedAt: null }).select("_id username").lean();
    if (!target) {
      return res.status(404).json({ success: false, message: `User @${cleanUsername} not found` });
    }
    if (target._id.toString() === userId.toString()) {
      return res.status(400).json({ success: false, message: "You cannot mute yourself" });
    }
    await User.findByIdAndUpdate(userId, { $addToSet: { "contentSettings.mutedAccounts": target._id } });
    const payload = await buildMongoSettingsPayload(userId, req.user.sessionId);
    res.status(201).json({
      success: true,
      message: `Account @${cleanUsername} muted`,
      mutedAccounts: payload?.settings?.content?.mutedAccounts || [],
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE /api/v1/settings/muted-accounts/:id -> Unmute an account
router.delete("/muted-accounts/:id", async (req, res) => {
  try {
    const userId = req.user.id;
    if (mongoose.isValidObjectId(req.params.id)) {
      await User.findByIdAndUpdate(userId, { $pull: { "contentSettings.mutedAccounts": req.params.id } });
    }
    const payload = await buildMongoSettingsPayload(userId, req.user.sessionId);
    res.json({
      success: true,
      message: "Account unmuted",
      mutedAccounts: payload?.settings?.content?.mutedAccounts || [],
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/v1/settings/hidden-posts/:postId -> Mark post as not interested / hidden
router.post("/hidden-posts/:postId", async (req, res) => {
  try {
    const userId = req.user.id;
    const { postId } = req.params;
    if (!mongoose.isValidObjectId(postId)) {
      return res.status(400).json({ success: false, message: "Invalid post ID" });
    }
    await User.findByIdAndUpdate(userId, { $addToSet: { "contentSettings.hiddenPostIds": postId } });
    res.json({ success: true, message: "Post hidden from your feed" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE /api/v1/settings/hidden-posts/:postId -> Unhide a post
router.delete("/hidden-posts/:postId", async (req, res) => {
  try {
    const userId = req.user.id;
    const { postId } = req.params;
    if (mongoose.isValidObjectId(postId)) {
      await User.findByIdAndUpdate(userId, { $pull: { "contentSettings.hiddenPostIds": postId } });
    }
    res.json({ success: true, message: "Post restored to your feed" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/v1/settings/storage -> Real storage & media usage stats for current user
router.get("/storage", async (req, res) => {
  try {
    const userId = req.user.id;
    if (isDbReady() && mongoose.isValidObjectId(userId)) {
      const [postsCount, draftsCount, archivedCount, mediaPostsCount, bookmarksCount, sessions] = await Promise.all([
        Post.countDocuments({ authorId: userId, isDeleted: { $ne: true }, isDraft: { $ne: true } }),
        Post.countDocuments({ authorId: userId, isDeleted: { $ne: true }, isDraft: true }),
        Post.countDocuments({ authorId: userId, isDeleted: { $ne: true }, isArchived: true }),
        Post.countDocuments({ authorId: userId, isDeleted: { $ne: true }, "media.0": { $exists: true } }),
        Bookmark.countDocuments({ userId }),
        authService.getActiveSessions(userId, req.user.sessionId).catch(() => []),
      ]);
      return res.json({
        success: true,
        storage: {
          postsCount,
          draftsCount,
          archivedCount,
          mediaPostsCount,
          bookmarksCount,
          activeSessionsCount: sessions.length,
        },
      });
    }
    res.json({
      success: true,
      storage: {
        postsCount: 0,
        draftsCount: 0,
        archivedCount: 0,
        mediaPostsCount: 0,
        bookmarksCount: 0,
        activeSessionsCount: 1,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/v1/settings/archive -> Trigger archival export of real MongoDB user data
router.post("/archive", async (req, res) => {
  try {
    const userId = req.user.id;
    if (isDbReady() && mongoose.isValidObjectId(userId)) {
      const [userDoc, postsCount, bookmarksCount, followersCount, followingCount] = await Promise.all([
        User.findById(userId).select("username email fullName bio website location createdAt").lean(),
        Post.countDocuments({ authorId: userId, isDeleted: { $ne: true } }),
        Bookmark.countDocuments({ userId }),
        Follow.countDocuments({ followingId: userId }),
        Follow.countDocuments({ followerId: userId }),
      ]);
      const exportData = {
        exportedAt: new Date().toISOString(),
        account: userDoc,
        stats: { postsCount, bookmarksCount, followersCount, followingCount },
      };
      return res.json({
        success: true,
        message: "Archive generated successfully",
        generatedAt: exportData.exportedAt,
        exportData,
      });
    }

    const user = store.findUser(userId);
    res.json({
      success: true,
      message: "Archive generation initialized",
      archiveUrl: `/downloads/staple_archive_${user.username || "curator"}.zip`,
      size: "1.4 MB",
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
