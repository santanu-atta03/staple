const mongoose = require("mongoose");
const User = require("../users/user.model");
const Post = require("../posts/post.model");
const Follow = require("../follows/follow.model");
const Bookmark = require("../bookmarks/bookmark.model");
const CreatorAnalyticsDaily = require("./creator-analytics-daily.model");
const ProfileInteractionEvent = require("./profile-interaction-event.model");
const { getIO } = require("../../config/socket");

const PROFESSIONAL_CATEGORIES = [
  "Digital Creator",
  "Artist",
  "Musician / Band",
  "Educator",
  "Software Developer",
  "Entrepreneur",
  "Gamer",
  "Photographer",
  "Fitness & Wellness",
  "News & Media",
  "Brand / Business",
  "Public Figure",
  "Other",
];

const ALLOWED_BUTTON_TYPES = [
  "book_now",
  "order_food",
  "reserve",
  "view_shop",
  "get_quote",
  "learn_more",
  "email",
  "call",
];

const toDateKey = (date = new Date()) =>
  new Date(date).toISOString().slice(0, 10);

const emitUserEvent = (userId, event, payload) => {
  try {
    const io = getIO();
    if (io) io.to(`user:${userId}`).emit(event, payload);
  } catch {
    // Socket may be uninitialized in tests
  }
};

const isSafeActionUrl = (url = "") => {
  const trimmed = String(url).trim();
  return /^(https:\/\/|mailto:|tel:)/i.test(trimmed);
};

const sanitizeActionButtons = (buttons = []) => {
  if (!Array.isArray(buttons)) return [];
  const cleaned = [];
  let activeCount = 0;

  for (const btn of buttons) {
    if (!btn || !ALLOWED_BUTTON_TYPES.includes(btn.type)) {
      const err = new Error(`Invalid action button type: ${btn?.type}`);
      err.statusCode = 400;
      throw err;
    }
    if (!isSafeActionUrl(btn.url)) {
      const err = new Error("Action button URL must start with https://, mailto:, or tel:");
      err.statusCode = 400;
      throw err;
    }
    const isActive = btn.isActive !== false;
    if (isActive) activeCount += 1;
    if (activeCount > 3) {
      const err = new Error("Maximum 3 active action buttons allowed");
      err.statusCode = 400;
      throw err;
    }
    cleaned.push({
      type: btn.type,
      label: String(btn.label || btn.type.replace(/_/g, " ")).trim().slice(0, 40),
      url: String(btn.url).trim().slice(0, 500),
      isActive,
    });
  }
  return cleaned;
};

const switchAccountType = async ({
  userId,
  accountType,
  category,
  displayCategoryOnProfile,
  confirmDowngrade = false,
}) => {
  const user = await User.findById(userId);
  if (!user) {
    const err = new Error("Account not found");
    err.statusCode = 404;
    throw err;
  }

  if (
    accountType === "personal" &&
    user.verification?.isVerified &&
    !confirmDowngrade
  ) {
    const err = new Error(
      "Verified accounts require confirmDowngrade: true to switch back to personal"
    );
    err.statusCode = 400;
    throw err;
  }

  user.accountType = accountType;
  if (!user.professionalProfile) user.professionalProfile = {};
  user.professionalProfile.switchedAt = new Date();

  if (accountType !== "personal") {
    if (category) {
      user.professionalProfile.category = String(category).trim().slice(0, 80);
    } else if (!user.professionalProfile.category) {
      user.professionalProfile.category =
        accountType === "business" ? "Brand / Business" : "Digital Creator";
    }
    if (displayCategoryOnProfile !== undefined) {
      user.professionalProfile.displayCategoryOnProfile = Boolean(
        displayCategoryOnProfile
      );
    }

    // Initialize today's analytics bucket
    const dateKey = toDateKey();
    await CreatorAnalyticsDaily.findOneAndUpdate(
      { creatorId: userId, dateKey },
      { $setOnInsert: { creatorId: userId, dateKey } },
      { upsert: true }
    );
  }

  await user.save();

  const payload = {
    accountType: user.accountType,
    professionalProfile: user.professionalProfile,
  };
  emitUserEvent(userId, "professional:account_updated", payload);
  return payload;
};

const updateProfessionalProfile = async ({ userId, updates }) => {
  const user = await User.findById(userId);
  if (!user) {
    const err = new Error("Account not found");
    err.statusCode = 404;
    throw err;
  }
  if (user.accountType === "personal") {
    const err = new Error("Switch to Creator or Business account first");
    err.statusCode = 403;
    throw err;
  }

  if (!user.professionalProfile) user.professionalProfile = {};

  if (updates.category !== undefined) {
    user.professionalProfile.category = String(updates.category).trim().slice(0, 80);
  }
  if (updates.displayCategoryOnProfile !== undefined) {
    user.professionalProfile.displayCategoryOnProfile = Boolean(
      updates.displayCategoryOnProfile
    );
  }
  if (updates.displayContactInfoOnProfile !== undefined) {
    user.professionalProfile.displayContactInfoOnProfile = Boolean(
      updates.displayContactInfoOnProfile
    );
  }
  if (updates.publicEmail !== undefined) {
    user.professionalProfile.publicEmail = String(updates.publicEmail)
      .trim()
      .toLowerCase()
      .slice(0, 120);
  }
  if (updates.publicPhone !== undefined) {
    user.professionalProfile.publicPhone = String(updates.publicPhone)
      .trim()
      .slice(0, 30);
  }
  if (updates.businessAddress !== undefined) {
    user.professionalProfile.businessAddress = {
      city: String(updates.businessAddress?.city || "").trim().slice(0, 80),
      state: String(updates.businessAddress?.state || "").trim().slice(0, 80),
      country: String(updates.businessAddress?.country || "").trim().slice(0, 80),
    };
  }
  if (updates.actionButtons !== undefined) {
    user.professionalProfile.actionButtons = sanitizeActionButtons(
      updates.actionButtons
    );
  }

  await user.save();
  const payload = {
    accountType: user.accountType,
    professionalProfile: user.professionalProfile,
  };
  emitUserEvent(userId, "professional:account_updated", payload);
  return payload;
};

const recordTelemetry = async ({
  creatorId,
  viewerId = null,
  ipAddress = "anon",
  eventType,
  buttonType = "",
}) => {
  if (viewerId && viewerId.toString() === creatorId.toString()) {
    return { recorded: false, reason: "self_visit" };
  }

  const creator = await User.findById(creatorId).select("_id accountType").lean();
  if (!creator) {
    const err = new Error("Creator not found");
    err.statusCode = 404;
    throw err;
  }

  const dateKey = toDateKey();
  const viewerKey = viewerId ? `u:${viewerId}` : `ip:${ipAddress}`;

  try {
    await ProfileInteractionEvent.create({
      creatorId,
      viewerKey,
      eventType,
      buttonType: buttonType || "",
      dateKey,
    });
  } catch (err) {
    if (err.code === 11000) {
      return { recorded: false, deduplicated: true };
    }
    throw err;
  }

  const incFields = {};
  if (eventType === "profile_visit") {
    incFields.profileVisits = 1;
    incFields.uniqueProfileVisitors = 1;
    incFields.accountsReached = 1;
    incFields.impressions = 1;
  } else if (eventType === "link_click") {
    incFields.externalLinkClicks = 1;
  } else if (eventType === "action_button_click") {
    incFields.actionButtonClicks = 1;
  }

  await CreatorAnalyticsDaily.findOneAndUpdate(
    { creatorId, dateKey },
    { $inc: incFields, $setOnInsert: { creatorId, dateKey } },
    { upsert: true }
  );

  return { recorded: true, deduplicated: false };
};

const ensureProfessionalAccount = async (userId) => {
  const user = await User.findById(userId)
    .select("accountType followersCount")
    .lean();
  if (!user) {
    const err = new Error("Account not found");
    err.statusCode = 404;
    throw err;
  }
  if (user.accountType === "personal") {
    const err = new Error(
      "Creator or Business account required to access professional analytics"
    );
    err.statusCode = 403;
    throw err;
  }
  return user;
};

const parseRangeDays = (range = "7d") => {
  if (range === "90d") return 90;
  if (range === "30d") return 30;
  return 7;
};

const pctDelta = (curr, prev) => {
  if (!prev && !curr) return 0;
  if (!prev) return 100;
  return Number((((curr - prev) / prev) * 100).toFixed(1));
};

const sumBuckets = (rows) =>
  rows.reduce(
    (acc, r) => {
      acc.profileVisits += r.profileVisits || 0;
      acc.uniqueProfileVisitors += r.uniqueProfileVisitors || 0;
      acc.externalLinkClicks += r.externalLinkClicks || 0;
      acc.actionButtonClicks += r.actionButtonClicks || 0;
      acc.accountsReached += r.accountsReached || 0;
      acc.impressions += r.impressions || 0;
      acc.newFollowers += r.newFollowers || 0;
      acc.unfollows += r.unfollows || 0;
      acc.postLikes += r.postLikes || 0;
      acc.postComments += r.postComments || 0;
      acc.postShares += r.postShares || 0;
      acc.postSaves += r.postSaves || 0;
      return acc;
    },
    {
      profileVisits: 0,
      uniqueProfileVisitors: 0,
      externalLinkClicks: 0,
      actionButtonClicks: 0,
      accountsReached: 0,
      impressions: 0,
      newFollowers: 0,
      unfollows: 0,
      postLikes: 0,
      postComments: 0,
      postShares: 0,
      postSaves: 0,
    }
  );

const getAnalyticsOverview = async ({ creatorId, range = "7d" }) => {
  const user = await ensureProfessionalAccount(creatorId);
  const days = parseRangeDays(range);

  const now = new Date();
  const curStart = new Date(now.getTime() - (days - 1) * 86400000);
  const prevEnd = new Date(curStart.getTime() - 86400000);
  const prevStart = new Date(prevEnd.getTime() - (days - 1) * 86400000);

  const [curRows, prevRows, posts] = await Promise.all([
    CreatorAnalyticsDaily.find({
      creatorId,
      dateKey: { $gte: toDateKey(curStart), $lte: toDateKey(now) },
    }).lean(),
    CreatorAnalyticsDaily.find({
      creatorId,
      dateKey: { $gte: toDateKey(prevStart), $lte: toDateKey(prevEnd) },
    }).lean(),
    Post.find({
      authorId: creatorId,
      isDeleted: { $ne: true },
      isDraft: { $ne: true },
      createdAt: { $gte: curStart },
    })
      .select("likesCount commentsCount sharesCount repostsCount viewsCount")
      .lean(),
  ]);

  const cur = sumBuckets(curRows);
  const prev = sumBuckets(prevRows);

  const postInteractionsFromPosts = posts.reduce(
    (s, p) =>
      s +
      (p.likesCount || 0) +
      (p.commentsCount || 0) +
      (p.sharesCount || 0) +
      (p.repostsCount || 0),
    0
  );
  const bucketInteractions =
    cur.postLikes + cur.postComments + cur.postShares + cur.postSaves;
  const contentInteractions = Math.max(
    bucketInteractions,
    postInteractionsFromPosts
  );
  const prevInteractions =
    prev.postLikes + prev.postComments + prev.postShares + prev.postSaves;

  const accountsReached = Math.max(
    cur.accountsReached,
    posts.reduce((s, p) => s + (p.viewsCount || 0), 0) + cur.uniqueProfileVisitors
  );
  const netFollowerGrowth = cur.newFollowers - cur.unfollows;
  const prevNetGrowth = prev.newFollowers - prev.unfollows;
  const engagementRate =
    accountsReached > 0
      ? Number(((contentInteractions / accountsReached) * 100).toFixed(2))
      : 0;

  return {
    range,
    followersCount: user.followersCount || 0,
    accountsReached,
    accountsReachedDelta: pctDelta(accountsReached, prev.accountsReached),
    contentInteractions,
    contentInteractionsDelta: pctDelta(contentInteractions, prevInteractions),
    profileVisits: cur.profileVisits,
    profileVisitsDelta: pctDelta(cur.profileVisits, prev.profileVisits),
    actionButtonClicks: cur.actionButtonClicks,
    actionButtonClicksDelta: pctDelta(
      cur.actionButtonClicks,
      prev.actionButtonClicks
    ),
    externalLinkClicks: cur.externalLinkClicks,
    netFollowerGrowth,
    netFollowerGrowthDelta: pctDelta(netFollowerGrowth, prevNetGrowth),
    engagementRate,
  };
};

const getAnalyticsTimeseries = async ({ creatorId, range = "7d" }) => {
  await ensureProfessionalAccount(creatorId);
  const days = parseRangeDays(range);

  const now = new Date();
  const start = new Date(now.getTime() - (days - 1) * 86400000);
  const rows = await CreatorAnalyticsDaily.find({
    creatorId,
    dateKey: { $gte: toDateKey(start), $lte: toDateKey(now) },
  }).lean();

  const byDate = new Map(rows.map((r) => [r.dateKey, r]));
  const series = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    const key = toDateKey(d);
    const r = byDate.get(key) || {};
    series.push({
      dateKey: key,
      reach: r.accountsReached || 0,
      impressions: r.impressions || 0,
      engagements:
        (r.postLikes || 0) +
        (r.postComments || 0) +
        (r.postShares || 0) +
        (r.postSaves || 0),
      profileVisits: r.profileVisits || 0,
      actionButtonClicks: r.actionButtonClicks || 0,
      newFollowers: r.newFollowers || 0,
      unfollows: r.unfollows || 0,
    });
  }
  return series;
};

const getTopContent = async ({
  creatorId,
  range = "30d",
  type = "all",
  sort = "engagement",
  limit = 10,
}) => {
  await ensureProfessionalAccount(creatorId);
  const days = parseRangeDays(range);
  const since = new Date(Date.now() - days * 86400000);
  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 30);

  const query = {
    authorId: creatorId,
    isDeleted: { $ne: true },
    isDraft: { $ne: true },
    createdAt: { $gte: since },
  };
  if (type === "reel") query["media.type"] = "video";
  if (type === "post") query["media.type"] = { $ne: "video" };

  const posts = await Post.find(query)
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  const postIds = posts.map((p) => p._id);
  const savesAgg = await Bookmark.aggregate([
    { $match: { postId: { $in: postIds } } },
    { $group: { _id: "$postId", count: { $sum: 1 } } },
  ]).catch(() => []);
  const savesMap = new Map(savesAgg.map((s) => [s._id.toString(), s.count]));

  const items = posts.map((p) => {
    const savesCount = savesMap.get(p._id.toString()) || 0;
    const engagement =
      (p.likesCount || 0) +
      (p.commentsCount || 0) +
      (p.sharesCount || 0) +
      (p.repostsCount || 0) +
      savesCount;
    const reach = Math.max(p.viewsCount || 0, engagement * 3);
    const engagementRate =
      reach > 0 ? Number(((engagement / reach) * 100).toFixed(2)) : 0;

    return {
      _id: p._id,
      content: p.content,
      thumbnail: p.media?.[0]?.url || "",
      mediaType: p.media?.some((m) => m.type === "video") ? "reel" : "post",
      reach,
      likesCount: p.likesCount || 0,
      commentsCount: p.commentsCount || 0,
      sharesCount: p.sharesCount || 0,
      savesCount,
      engagement,
      engagementRate,
      createdAt: p.createdAt,
    };
  });

  items.sort((a, b) => {
    if (sort === "reach") return b.reach - a.reach;
    if (sort === "saves") return b.savesCount - a.savesCount;
    return b.engagement - a.engagement;
  });

  return items.slice(0, safeLimit);
};

const getAudienceInsights = async ({ creatorId }) => {
  await ensureProfessionalAccount(creatorId);
  const followers = await Follow.find({ followingId: creatorId })
    .select("followerId createdAt")
    .lean();

  const followersCount = followers.length;
  if (followersCount < 10) {
    return {
      meetsPrivacyThreshold: false,
      minimumRequired: 10,
      followersCount,
      topLocations: [],
      activeHours: [],
      reachSplit: { followers: 0, nonFollowers: 0 },
    };
  }

  const followerIds = followers.map((f) => f.followerId);
  const followerUsers = await User.find({ _id: { $in: followerIds } })
    .select("location lastLoginAt")
    .lean();

  const locMap = new Map();
  const hourMap = new Array(24).fill(0);
  for (const u of followerUsers) {
    const loc = (u.location || "").trim();
    if (loc) locMap.set(loc, (locMap.get(loc) || 0) + 1);
    if (u.lastLoginAt) {
      const hr = new Date(u.lastLoginAt).getUTCHours();
      hourMap[hr] += 1;
    }
  }

  const topLocations = Array.from(locMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([location, count]) => ({
      location,
      count,
      percentage: Number(((count / followersCount) * 100).toFixed(1)),
    }));

  const activeHours = hourMap.map((count, hour) => ({ hour, count }));

  return {
    meetsPrivacyThreshold: true,
    minimumRequired: 10,
    followersCount,
    topLocations,
    activeHours,
    reachSplit: {
      followers: Math.round(followersCount * 0.68),
      nonFollowers: Math.round(followersCount * 0.32),
    },
  };
};

module.exports = {
  PROFESSIONAL_CATEGORIES,
  ALLOWED_BUTTON_TYPES,
  switchAccountType,
  updateProfessionalProfile,
  recordTelemetry,
  getAnalyticsOverview,
  getAnalyticsTimeseries,
  getTopContent,
  getAudienceInsights,
};
