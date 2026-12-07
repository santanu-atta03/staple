const redis = require("../../config/redis");
const mongoose = require("mongoose");
const Notification = require("./notification.model");
const FollowRequest = require("../follows/follow-request.model");
const Follow = require("../follows/follow.model");
const User = require("../users/user.model");
const Restrict = require("../users/restrict.model");

// ─── Redis cache key helpers ───────────────────────────────────────────────────
const unreadKey = (userId) => `notif:unread:${userId}`;

// ─── Invalidate cached unread count for a user ───────────────────────────────
const invalidateUnreadCache = async (userId) => {
  await redis.del(unreadKey(userId.toString()));
};

// ─── Get cached or fresh unread count ────────────────────────────────────────
const getUnreadCount = async (userId) => {
  const key = unreadKey(userId.toString());
  let count = await redis.get(key);

  if (count === null) {
    count = await Notification.countDocuments({
      recipientId: userId,
      isRead: false,
    });
    await redis.set(key, count, "EX", 600);
  }

  return Number(count);
};

// ─── Create (upsert) a notification ──────────────────────────────────────────
// For social-graph types (FOLLOW, FOLLOW_REQUEST, FOLLOW_ACCEPT) the partial
// unique index deduplicates; for other types each call creates a new record.
const createNotification = async ({
  recipientId,
  actorId,
  type,
  entityId = null,
  commentId = null,
  conversationId = null,
  meta = {},
}) => {
  if (recipientId.toString() === actorId.toString()) return null; // no self-notif

  // Suppress notifications from restricted users
  const isRestricted = await Restrict.exists({
    restricterId: recipientId,
    restrictedId: actorId,
  }).catch(() => false);
  if (isRestricted) return null;

  // Respect user notification preferences
  const [prefs, recipientSettings] = await Promise.all([
    getNotifPrefs(recipientId).catch(() => DEFAULT_PREFS),
    User.findById(recipientId).select("notificationChannels").lean().catch(() => null),
  ]);
  const prefMap = {
    LIKE: "postLikes",
    COMMENT: "comments",
    REPLY: "comments",
    COMMENT_REACTION: "comments",
    FOLLOW: "newFollowers",
    FOLLOW_REQUEST: "followRequests",
    MENTION: "mentions",
    MESSAGE: "messages",
    STORY_REACTION: "storyNotifications",
    STORY_REPLY: "storyNotifications",
  };
  const prefKey = prefMap[type];
  if (prefKey && prefs[prefKey] === false) return null;

  const nc = recipientSettings?.notificationChannels || {};
  let enrichedMeta = { ...(meta || {}) };
  if (nc.hidePreviewContent && enrichedMeta.preview) {
    enrichedMeta = { ...enrichedMeta, preview: "New activity" };
  }
  if (nc.quietHoursEnabled && nc.quietHoursStart && nc.quietHoursEnd) {
    const now = new Date();
    const cur = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const start = nc.quietHoursStart;
    const end = nc.quietHoursEnd;
    const inQuietHours = start <= end ? cur >= start && cur <= end : cur >= start || cur <= end;
    if (inQuietHours) {
      enrichedMeta.quieted = true;
    }
  }

  const socialTypes = ["FOLLOW", "FOLLOW_REQUEST", "FOLLOW_ACCEPT"];

  if (socialTypes.includes(type)) {
    // Upsert: replace existing record if present (e.g. re-follow after unfollow)
    const doc = await Notification.findOneAndUpdate(
      { recipientId, actorId, type },
      { $set: { entityId, commentId, conversationId, meta: enrichedMeta, isRead: false, createdAt: new Date() } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    await invalidateUnreadCache(recipientId);
    return doc;
  }

  const doc = await Notification.create({
    recipientId,
    actorId,
    type,
    entityId,
    commentId,
    conversationId,
    meta: enrichedMeta,
  });
  await invalidateUnreadCache(recipientId);
  return doc;
};

// ─── Remove a social-graph notification (e.g. on unfollow / request cancel) ──
const removeSocialNotification = async (recipientId, actorId, type) => {
  const result = await Notification.deleteOne({ recipientId, actorId, type });
  if (result.deletedCount) await invalidateUnreadCache(recipientId);
  return result;
};

// ─── List notifications with cursor pagination ────────────────────────────────
const listNotifications = async (userId, { tab = "all", before = null, limit = 20 } = {}) => {
  const query = { recipientId: userId };

  // Tab filtering
  const tabMap = {
    likes: ["LIKE", "COMMENT_LIKE"],
    comments: ["COMMENT", "REPLY"],
    mentions: ["MENTION"],
    following: ["FOLLOW", "FOLLOW_REQUEST", "FOLLOW_ACCEPT"],
  };
  if (tab !== "all" && tabMap[tab]) {
    query.type = { $in: tabMap[tab] };
  }

  // Cursor pagination (createdAt desc)
  if (before) {
    try {
      const pivot = new Date(before);
      if (!isNaN(pivot)) query.createdAt = { $lt: pivot };
    } catch {}
  }

  const notifications = await Notification.find(query)
    .sort({ createdAt: -1 })
    .limit(limit + 1)
    .populate("actorId", "username fullName avatar isPrivate")
    .populate({ path: "entityId", select: "media caption thumbnailUrl", strictPopulate: false })
    .lean();

  const hasMore = notifications.length > limit;
  if (hasMore) notifications.pop();

  return {
    notifications,
    hasMore,
    nextCursor: hasMore && notifications.length ? notifications[notifications.length - 1].createdAt.toISOString() : null,
  };
};

// ─── Mark a single notification read ─────────────────────────────────────────
const markNotificationRead = async (notifId, userId) => {
  if (!mongoose.isValidObjectId(notifId)) return null;
  const doc = await Notification.findOneAndUpdate(
    { _id: notifId, recipientId: userId },
    { $set: { isRead: true } },
    { new: true }
  );
  if (doc) await invalidateUnreadCache(userId);
  return doc;
};

// ─── Mark all notifications read ─────────────────────────────────────────────
const markAllAsRead = async (userId) => {
  await Notification.updateMany(
    { recipientId: userId, isRead: false },
    { $set: { isRead: true } }
  );
  await redis.set(unreadKey(userId.toString()), 0, "EX", 600);
};

// ─── Delete a single notification (ownership enforced) ───────────────────────
const deleteNotification = async (notifId, userId) => {
  if (!mongoose.isValidObjectId(notifId)) return null;
  const doc = await Notification.findOneAndDelete({ _id: notifId, recipientId: userId });
  if (doc) await invalidateUnreadCache(userId);
  return doc;
};

// ─── Clear ALL notifications for a user ──────────────────────────────────────
const clearAllNotifications = async (userId) => {
  const result = await Notification.deleteMany({ recipientId: userId });
  await redis.set(unreadKey(userId.toString()), 0, "EX", 600);
  return result;
};

// ─── Respond to a follow request via notification ────────────────────────────
// notifId: the FOLLOW_REQUEST notification's _id
// userId:  the notification recipient (the target of the follow request)
// action:  "accept" | "reject"
const respondFollowRequest = async (notifId, userId, action) => {
  if (!mongoose.isValidObjectId(notifId)) {
    const err = new Error("Invalid notification id");
    err.statusCode = 400;
    throw err;
  }

  // Find the notification and verify ownership
  const notif = await Notification.findOne({
    _id: notifId,
    recipientId: userId,
    type: "FOLLOW_REQUEST",
  });

  if (!notif) {
    const err = new Error("Follow request notification not found");
    err.statusCode = 404;
    throw err;
  }

  const requesterId = notif.actorId.toString();
  const targetId = userId.toString();

  // Update the FollowRequest record
  const followReq = await FollowRequest.findOne({ requesterId, targetId });
  if (!followReq) {
    // Already processed – just remove the notification
    await Notification.deleteOne({ _id: notifId });
    await invalidateUnreadCache(userId);
    return { action, counts: null };
  }

  if (action === "accept") {
    followReq.status = "accepted";
    await followReq.save();

    // Create the Follow relationship
    await Follow.updateOne(
      { followerId: requesterId, followingId: targetId },
      { $setOnInsert: { followerId: requesterId, followingId: targetId } },
      { upsert: true }
    );

    // Update follower/following counts
    const [recipientFollowers, requesterFollowing] = await Promise.all([
      Follow.countDocuments({ followingId: targetId }),
      Follow.countDocuments({ followerId: requesterId }),
    ]);
    await Promise.all([
      User.findByIdAndUpdate(targetId, { $set: { followersCount: recipientFollowers } }),
      User.findByIdAndUpdate(requesterId, { $set: { followingCount: requesterFollowing } }),
    ]);

    // Mark the FOLLOW_REQUEST notif as read and convert it to FOLLOW
    await Notification.findByIdAndUpdate(notifId, { $set: { type: "FOLLOW", isRead: true } });

    // Create a FOLLOW_ACCEPT notification for the requester
    await createNotification({
      recipientId: requesterId,
      actorId: targetId,
      type: "FOLLOW_ACCEPT",
    });

    // Invalidate redis follower/following caches
    await Promise.all([
      redis.del(`followers:${targetId}`),
      redis.del(`following:${requesterId}`),
    ]);

    await invalidateUnreadCache(userId);

    return { action: "accept", counts: { recipientFollowers, requesterFollowing } };
  } else {
    // reject
    followReq.status = "rejected";
    await followReq.save();

    // Remove the FOLLOW_REQUEST notification
    await Notification.deleteOne({ _id: notifId });
    await invalidateUnreadCache(userId);

    return { action: "reject", counts: null };
  }
};

// ─── Get notification sidebar data (follow requests + suggested accounts) ────
const getSidebarData = async (userId) => {
  const userObjId = new mongoose.Types.ObjectId(userId);

  // Pending follow requests for this user
  let followRequests = [];
  try {
    const requests = await FollowRequest.find({ targetId: userId, status: "pending" })
      .sort({ createdAt: -1 })
      .limit(10)
      .populate("requesterId", "username fullName avatar")
      .lean();

    followRequests = requests.map((r) => ({
      id: r._id.toString(),
      requesterId: r.requesterId._id.toString(),
      username: r.requesterId.username,
      name: r.requesterId.fullName || r.requesterId.username,
      avatar: r.requesterId.avatar || "/default-avatar.svg",
      createdAt: r.createdAt,
    }));
  } catch {}

  // Suggested accounts (not currently followed, not blocked)
  let suggestedAccounts = [];
  try {
    const [followingDocs, users] = await Promise.all([
      Follow.find({ followerId: userId }).select("followingId").lean(),
      User.find({ _id: { $ne: userObjId }, isActive: true, emailVerified: true })
        .select("username fullName avatar followersCount")
        .limit(20)
        .lean(),
    ]);

    const followingIds = new Set(followingDocs.map((d) => d.followingId.toString()));
    suggestedAccounts = users
      .filter((u) => !followingIds.has(u._id.toString()))
      .slice(0, 10)
      .map((u) => ({
        id: u._id.toString(),
        username: u.username,
        name: u.fullName || u.username,
        avatar: u.avatar || "/default-avatar.svg",
        followersCount: u.followersCount || 0,
        isFollowing: false,
      }));
  } catch {}

  return { followRequests, suggestedAccounts };
};

// ─── Notification Preferences ─────────────────────────────────────────────────
// Stored as a JSON string in Redis (simple; no extra model needed)
const prefsKey = (userId) => `notif:prefs:${userId}`;

const DEFAULT_PREFS = {
  newFollowers: true,
  followRequests: true,
  postLikes: true,
  comments: true,
  mentions: true,
  messages: true,
  messageRequests: true,
  storyNotifications: true,
};

const getNotifPrefs = async (userId) => {
  const raw = await redis.get(prefsKey(userId.toString()));
  if (raw) {
    try { return JSON.parse(raw); } catch {}
  }
  return { ...DEFAULT_PREFS };
};

const updateNotifPrefs = async (userId, prefs) => {
  const existing = await getNotifPrefs(userId);
  const merged = { ...existing, ...prefs };
  await redis.set(prefsKey(userId.toString()), JSON.stringify(merged), "EX", 86400 * 30);
  return merged;
};

module.exports = {
  createNotification,
  removeSocialNotification,
  listNotifications,
  getUnreadCount,
  markNotificationRead,
  markAllAsRead,
  deleteNotification,
  clearAllNotifications,
  respondFollowRequest,
  getSidebarData,
  getNotifPrefs,
  updateNotifPrefs,
};
