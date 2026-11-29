const mongoose = require("mongoose");
const User = require("../users/user.model");
const Post = require("../posts/post.model");
const Follow = require("../follows/follow.model");
const FollowRequest = require("../follows/follow-request.model");
const Block = require("../users/block.model");
const SearchHistory = require("../users/search-history.model");
const { canViewPost } = require("../posts/post.service");

const escapeRegex = (value = "") => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizeHashtag = (raw = "") =>
  String(raw)
    .trim()
    .replace(/^#+/, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "");

const getBlockedUserIds = async (viewerId) => {
  if (!viewerId || !mongoose.isValidObjectId(viewerId)) return [];
  const blocks = await Block.find({
    $or: [{ blockerId: viewerId }, { blockedId: viewerId }],
  })
    .select("blockerId blockedId")
    .lean();
  const viewerStr = viewerId.toString();
  return blocks.map((b) =>
    b.blockerId.toString() === viewerStr ? b.blockedId.toString() : b.blockerId.toString()
  );
};

/**
 * Search registered users by username or fullName (case-insensitive, partial match).
 * NEVER excludes already-followed users. Excludes self, blocked, suspended, and unverified/inactive users.
 */
const searchPeople = async (query, viewerId = null, { page = 1, limit = 20 } = {}) => {
  const q = String(query || "").trim();
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(Math.max(1, parseInt(limit, 10) || 20), 40);
  const skip = (safePage - 1) * safeLimit;

  const blockedIds = await getBlockedUserIds(viewerId);
  const excludedIds = [...blockedIds];
  if (viewerId && mongoose.isValidObjectId(viewerId)) {
    excludedIds.push(viewerId.toString());
  }

  const filter = {
    isActive: true,
    isSuspended: { $ne: true },
    deletedAt: null,
    emailVerified: true,
    ...(excludedIds.length ? { _id: { $nin: excludedIds } } : {}),
  };

  if (q.length > 0) {
    const cleanQ = q.replace(/^@+/, "");
    const escaped = escapeRegex(cleanQ);
    filter.$or = [
      { username: { $regex: escaped, $options: "i" } },
      { fullName: { $regex: escaped, $options: "i" } },
    ];
  }

  const [users, totalCount] = await Promise.all([
    User.find(filter)
      .select("_id username fullName avatar bio followersCount isPrivate emailVerified")
      .sort(q.length > 0 ? { followersCount: -1, username: 1 } : { followersCount: -1, createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    User.countDocuments(filter),
  ]);

  const userIds = users.map((u) => u._id);
  let followingSet = new Set();
  let requestedSet = new Set();

  if (viewerId && mongoose.isValidObjectId(viewerId) && userIds.length) {
    const [follows, requests] = await Promise.all([
      Follow.find({ followerId: viewerId, followingId: { $in: userIds } })
        .select("followingId")
        .lean(),
      FollowRequest.find({
        requesterId: viewerId,
        targetId: { $in: userIds },
        status: "pending",
      })
        .select("targetId")
        .lean(),
    ]);
    followingSet = new Set(follows.map((f) => f.followingId.toString()));
    requestedSet = new Set(requests.map((r) => r.targetId.toString()));
  }

  const people = users.map((u) => {
    const uid = u._id.toString();
    const isFollowing = followingSet.has(uid);
    const isRequested = !isFollowing && requestedSet.has(uid);
    return {
      id: uid,
      _id: uid,
      username: u.username,
      fullName: u.fullName || u.username,
      name: u.fullName || u.username,
      avatar: u.avatar || "/default-avatar.svg",
      bio: u.bio || "",
      followersCount: u.followersCount || 0,
      isPrivate: Boolean(u.isPrivate),
      isVerified: Boolean(u.emailVerified),
      isFollowing,
      isRequested,
      followStatus: isFollowing ? "following" : isRequested ? "requested" : "follow",

      subtitle: `@${u.username}`,
    };
  });

  return {
    people,
    page: safePage,
    limit: safeLimit,
    totalCount,
    hasMore: skip + users.length < totalCount,
  };
};

/**
 * Search accessible posts by caption, hashtag, location, or creator username/name.
 */
const searchPosts = async (
  query,
  viewerId = null,
  { page = 1, limit = 20, type = "all", sort = "relevant" } = {}
) => {
  const q = String(query || "").trim();
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(Math.max(1, parseInt(limit, 10) || 20), 40);

  const blockedIds = await getBlockedUserIds(viewerId);
  const filter = {
    isDeleted: { $ne: true },
    isDraft: { $ne: true },
    isArchived: { $ne: true },
    ...(blockedIds.length ? { authorId: { $nin: blockedIds } } : {}),
  };

  if (type === "photos") {
    filter["media.type"] = "image";
  } else if (type === "videos" || type === "reels") {
    filter["media.type"] = "video";
  }

  if (q.length > 0) {
    const escaped = escapeRegex(q);
    const normalizedTag = normalizeHashtag(q);
    const matchingAuthors = await User.find({
      isActive: true,
      isSuspended: { $ne: true },
      deletedAt: null,
      $or: [
        { username: { $regex: escaped, $options: "i" } },
        { fullName: { $regex: escaped, $options: "i" } },
      ],
    })
      .select("_id")
      .limit(20)
      .lean();

    const orClauses = [
      { content: { $regex: escaped, $options: "i" } },
      { location: { $regex: escaped, $options: "i" } },
    ];
    if (normalizedTag) {
      orClauses.push({ tags: { $elemMatch: { $regex: `^#?${escapeRegex(normalizedTag)}$`, $options: "i" } } });
    }
    if (matchingAuthors.length) {
      orClauses.push({ authorId: { $in: matchingAuthors.map((a) => a._id) } });
    }
    filter.$or = orClauses;
  }

  const sortSpec =
    sort === "recent" || sort === "newest"
      ? { createdAt: -1, _id: -1 }
      : { likesCount: -1, commentsCount: -1, createdAt: -1 };

  const candidates = await Post.find(filter)
    .sort(sortSpec)
    .limit(120)
    .populate("authorId", "username fullName avatar emailVerified isActive isPrivate isSuspended")
    .lean();

  const visible = [];
  for (const post of candidates) {
    if (!post.authorId || post.authorId.isActive === false || post.authorId.isSuspended) continue;
    if (await canViewPost(post, viewerId)) {
      visible.push({
        ...post,
        _id: post._id.toString(),
        authorId: {
          _id: post.authorId._id.toString(),
          id: post.authorId._id.toString(),
          username: post.authorId.username,
          name: post.authorId.fullName || post.authorId.username,
          avatar: post.authorId.avatar || "/default-avatar.svg",
          isVerified: Boolean(post.authorId.emailVerified),
        },
      });
    }
  }

  const start = (safePage - 1) * safeLimit;
  const posts = visible.slice(start, start + safeLimit);
  return {
    posts,
    page: safePage,
    limit: safeLimit,
    totalCount: visible.length,
    hasMore: start + posts.length < visible.length,
  };
};

/**
 * Aggregate trending & matching hashtags from public, non-deleted posts.
 */
const searchHashtags = async (query = "", { limit = 15 } = {}) => {
  const normalized = normalizeHashtag(query);
  const safeLimit = Math.min(Math.max(1, parseInt(limit, 10) || 15), 30);

  const pipeline = [
    {
      $match: {
        isDeleted: { $ne: true },
        isDraft: { $ne: true },
        isArchived: { $ne: true },
        visibility: "public",
        tags: { $exists: true, $ne: [] },
      },
    },
    { $unwind: "$tags" },
    {
      $project: {
        tag: {
          $toLower: {
            $replaceAll: { input: "$tags", find: "#", replacement: "" },
          },
        },
        likesCount: { $ifNull: ["$likesCount", 0] },
        commentsCount: { $ifNull: ["$commentsCount", 0] },
        createdAt: 1,
      },
    },
    ...(normalized
      ? [{ $match: { tag: { $regex: escapeRegex(normalized), $options: "i" } } }]
      : []),
    {
      $group: {
        _id: "$tag",
        postsCount: { $sum: 1 },
        engagementSum: { $sum: { $add: ["$likesCount", { $multiply: ["$commentsCount", 2] }] } },
        latestAt: { $max: "$createdAt" },
      },
    },
    { $match: { _id: { $ne: "" } } },
    { $sort: { postsCount: -1, engagementSum: -1, latestAt: -1 } },
    { $limit: safeLimit },
  ];

  const rows = await Post.aggregate(pipeline);
  return rows.map((r) => ({
    tag: r._id,
    hashtag: `#${r._id}`,
    postsCount: r.postsCount,
    engagementSum: r.engagementSum,
  }));
};

const getHashtagDetail = async (rawTag, viewerId = null, { page = 1, limit = 20, sort = "trending" } = {}) => {
  const tag = normalizeHashtag(rawTag);
  if (!tag) {
    const err = new Error("Invalid hashtag");
    err.statusCode = 400;
    throw err;
  }

  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(Math.max(1, parseInt(limit, 10) || 20), 40);
  const blockedIds = await getBlockedUserIds(viewerId);

  const candidates = await Post.find({
    isDeleted: { $ne: true },
    isDraft: { $ne: true },
    isArchived: { $ne: true },
    tags: { $elemMatch: { $regex: `^#?${escapeRegex(tag)}$`, $options: "i" } },
    ...(blockedIds.length ? { authorId: { $nin: blockedIds } } : {}),
  })
    .sort(sort === "newest" ? { createdAt: -1 } : { likesCount: -1, commentsCount: -1, createdAt: -1 })
    .limit(120)
    .populate("authorId", "username fullName avatar emailVerified isActive isPrivate isSuspended")
    .lean();

  const visible = [];
  for (const post of candidates) {
    if (!post.authorId || post.authorId.isActive === false || post.authorId.isSuspended) continue;
    if (await canViewPost(post, viewerId)) {
      visible.push({
        ...post,
        _id: post._id.toString(),
        authorId: {
          _id: post.authorId._id.toString(),
          id: post.authorId._id.toString(),
          username: post.authorId.username,
          name: post.authorId.fullName || post.authorId.username,
          avatar: post.authorId.avatar || "/default-avatar.svg",
          isVerified: Boolean(post.authorId.emailVerified),
        },
      });
    }
  }

  const start = (safePage - 1) * safeLimit;
  const posts = visible.slice(start, start + safeLimit);
  const relatedTags = (await searchHashtags("", { limit: 8 })).filter((t) => t.tag !== tag);

  return {
    tag,
    hashtag: `#${tag}`,
    postsCount: visible.length,
    posts,
    page: safePage,
    limit: safeLimit,
    hasMore: start + posts.length < visible.length,
    relatedTags,
  };
};

const getSearchSuggestions = async (query, viewerId = null) => {
  const q = String(query || "").trim();
  const [peopleRes, hashtags, history] = await Promise.all([
    q.length >= 1 ? searchPeople(q, viewerId, { page: 1, limit: 5 }) : Promise.resolve({ people: [] }),
    searchHashtags(q, { limit: 5 }),
    viewerId && mongoose.isValidObjectId(viewerId) ? getSearchHistory(viewerId, 5) : Promise.resolve([]),
  ]);

  return {
    people: peopleRes.people || [],
    hashtags,
    history,
  };
};

const getSearchHistory = async (userId, limit = 15) => {
  if (!userId || !mongoose.isValidObjectId(userId)) return [];
  const docs = await SearchHistory.find({ userId })
    .sort({ updatedAt: -1 })
    .limit(limit)
    .lean();
  return docs.map((d) => ({
    id: d._id.toString(),
    _id: d._id.toString(),
    query: d.query,
    type: d.type,
    targetUsername: d.targetUsername || "",
    updatedAt: d.updatedAt,
  }));
};

const saveSearchHistory = async (userId, { query, type = "all", targetUsername = "" }) => {
  const clean = String(query || "").trim().slice(0, 100);
  if (!clean || !userId || !mongoose.isValidObjectId(userId)) return null;
  const safeType = ["all", "people", "post", "hashtag"].includes(type) ? type : "all";

  const entry = await SearchHistory.findOneAndUpdate(
    { userId, query: clean, type: safeType },
    { $set: { targetUsername: String(targetUsername || "").trim(), updatedAt: new Date() } },
    { upsert: true, returnDocument: "after" }
  ).lean();

  // Keep only the 20 most recent history entries per user
  const old = await SearchHistory.find({ userId })
    .sort({ updatedAt: -1 })
    .skip(20)
    .select("_id")
    .lean();
  if (old.length) {
    await SearchHistory.deleteMany({ _id: { $in: old.map((o) => o._id) } });
  }

  return {
    id: entry._id.toString(),
    query: entry.query,
    type: entry.type,
    targetUsername: entry.targetUsername || "",
  };
};

const deleteSearchHistoryItem = async (userId, historyId) => {
  if (!mongoose.isValidObjectId(historyId)) return false;
  const res = await SearchHistory.deleteOne({ _id: historyId, userId });
  return res.deletedCount > 0;
};

const clearSearchHistory = async (userId) => {
  await SearchHistory.deleteMany({ userId });
  return true;
};

module.exports = {
  normalizeHashtag,
  searchPeople,
  searchPosts,
  searchHashtags,
  getHashtagDetail,
  getSearchSuggestions,
  getSearchHistory,
  saveSearchHistory,
  deleteSearchHistoryItem,
  clearSearchHistory,
};
