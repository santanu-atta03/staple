const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const authenticate = require("../middleware/auth.middleware");
const rateLimit = require("../middleware/rateLimit.middleware");
const User = require("../modules/users/user.model");
const Post = require("../modules/posts/post.model");
const Like = require("../modules/likes/like.model");
const Bookmark = require("../modules/bookmarks/bookmark.model");
const Comment = require("../modules/comments/comment.model");
const Follow = require("../modules/follows/follow.model");
const Block = require("../modules/users/block.model");
const Restrict = require("../modules/users/restrict.model");
const redis = require("../config/redis");
const commentService = require("../modules/comments/comment.service");
const followService = require("../modules/follows/follow.service");
const postService = require("../modules/posts/post.service");
const searchService = require("../modules/search/search.service");

router.use(authenticate.optionalAuthenticate);

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getPublicPostQuery = () => ({
  isDeleted: { $ne: true },
  isDraft: { $ne: true },
  isArchived: { $ne: true },
  $or: [{ visibility: "public" }, { visibility: { $exists: false } }],
});

const computeTrendingScore = (post) => {
  const ageHours = Math.max(0, (Date.now() - new Date(post.createdAt || Date.now()).getTime()) / 3600000);
  const engagement =
    Math.min(500, (post.likesCount || 0)) * 2 +
    Math.min(300, (post.commentsCount || 0)) * 3 +
    Math.min(200, (post.sharesCount || 0)) * 4 +
    1;
  return engagement / Math.pow(ageHours + 2, 1.3);
};

const computePersonalizedExploreScore = (post, { followingSet, preferredTags, interactedCreators }) => {
  const trending = computeTrendingScore(post);
  const authorId = (post.authorId?._id || post.authorId || "").toString();
  let tagAffinity = 0;
  for (const t of post.tags || []) {
    const norm = String(t).replace(/^#+/, "").toLowerCase();
    if (preferredTags.has(norm)) tagAffinity += 8;
  }
  tagAffinity = Math.min(24, tagAffinity);
  const creatorAffinity = interactedCreators.has(authorId) ? 6 : 0;
  // Mild discovery boost for creators not yet followed so Explore introduces new voices
  const discoveryBoost = !followingSet.has(authorId) ? 4 : 0;
  return trending + tagAffinity + creatorAffinity + discoveryBoost;
};

const applyCreatorDiversity = (posts, maxPerAuthor = 2) => {
  const counts = new Map();
  const primary = [];
  const overflow = [];
  for (const post of posts) {
    const aid = (post.authorId?._id || post.authorId || "").toString();
    const c = counts.get(aid) || 0;
    if (c < maxPerAuthor) {
      counts.set(aid, c + 1);
      primary.push(post);
    } else {
      overflow.push(post);
    }
  }
  return [...primary, ...overflow];
};

const mapPost = (post, { likedIds, savedIds, followingIds, commentsByPost }) => {
  const author = post.authorId;
  return {
    ...post,
    authorId: {
      _id: author._id.toString(),
      id: author._id.toString(),
      username: author.username,
      name: author.fullName || author.username,
      avatar: author.avatar || "/default-avatar.svg",
      isVerified: Boolean(author.emailVerified),
      isFollowing: followingIds.has(author._id.toString()),
    },
    isLiked: likedIds.has(post._id.toString()),
    isSaved: savedIds.has(post._id.toString()),
    comments: commentsByPost.get(post._id.toString()) || [],
    tags: post.tags || [],
    location: post.location || "",
  };
};

const mapComment = (comment) => ({
  _id: comment._id.toString(),
  content: comment.content,
  createdAt: comment.createdAt,
  author: {
    _id: comment.userId._id.toString(),
    userId: comment.userId._id.toString(),
    username: comment.userId.username,
    name: comment.userId.fullName || comment.userId.username,
    avatar: comment.userId.avatar || "/default-avatar.svg",
  },
  replies: [],
});

const getPostInteractions = async (posts, userId) => {
  const postIds = posts.map((post) => post._id);
  const authorIds = posts.map((post) => post.authorId._id);
  const [likes, bookmarks, follows, comments] = await Promise.all([
    userId ? Like.find({ userId, postId: { $in: postIds } }).select("postId").lean() : [],
    userId
      ? Bookmark.find({ userId, postId: { $in: postIds } }).select("postId").lean()
      : [],
    userId
      ? Follow.find({ followerId: userId, followingId: { $in: authorIds } })
          .select("followingId")
          .lean()
      : [],
    Comment.find({
      postId: { $in: postIds },
      parentCommentId: null,
      isDeleted: { $ne: true },
    })
      .sort({ createdAt: 1 })
      .populate("userId", "username fullName avatar")
      .lean(),
  ]);
  const commentsByPost = new Map();
  for (const comment of comments) {
    if (!comment.userId) continue;
    const postKey = comment.postId.toString();
    const list = commentsByPost.get(postKey) || [];
    list.push(mapComment(comment));
    commentsByPost.set(postKey, list);
  }
  return {
    likedIds: new Set(likes.map((like) => like.postId.toString())),
    savedIds: new Set(bookmarks.map((bookmark) => bookmark.postId.toString())),
    followingIds: new Set(follows.map((follow) => follow.followingId.toString())),
    commentsByPost,
  };
};

router.get("/", async (req, res, next) => {
  try {
    const {
      category = "for-you",
      view = "all",
      q = "",
      location = "",
      sort = "trending",
      page = 1,
      limit = 24,
    } = req.query;
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(Math.max(1, parseInt(limit, 10) || 24), 48);
    const userId = req.user?._id || req.user?.id;

    let blockedIds = [];
    let restrictedIds = [];
    let mutedAccounts = [];
    let hiddenPostIds = [];
    let mutedWords = [];
    const preferredTags = new Set();
    const interactedCreators = new Set();
    const followingSet = new Set();

    if (userId && mongoose.isValidObjectId(userId)) {
      const [blocks, restricts, viewerDoc, follows, recentLikes, recentBookmarks] = await Promise.all([
        Block.find({ $or: [{ blockerId: userId }, { blockedId: userId }] })
          .select("blockerId blockedId")
          .lean(),
        Restrict.find({ restricterId: userId }).select("restrictedId").lean(),
        User.findById(userId).select("contentSettings").lean(),
        Follow.find({ followerId: userId }).select("followingId").lean(),
        Like.find({ userId }).sort({ createdAt: -1 }).limit(30).select("postId").lean(),
        Bookmark.find({ userId }).sort({ createdAt: -1 }).limit(20).select("postId").lean(),
      ]);

      blockedIds = blocks.map((b) =>
        b.blockerId.toString() === userId.toString() ? b.blockedId : b.blockerId
      );
      restrictedIds = restricts.map((r) => r.restrictedId);

      const cs = viewerDoc?.contentSettings || {};
      mutedAccounts = Array.isArray(cs.mutedAccounts) ? cs.mutedAccounts : [];
      hiddenPostIds = Array.isArray(cs.hiddenPostIds) ? cs.hiddenPostIds : [];
      mutedWords = Array.isArray(cs.mutedWords)
        ? cs.mutedWords.map((w) => String(w).toLowerCase()).filter(Boolean)
        : [];
      (cs.preferredTopics || []).forEach((t) =>
        preferredTags.add(searchService.normalizeHashtag(t))
      );

      follows.forEach((f) => followingSet.add(f.followingId.toString()));

      const signalIds = Array.from(
        new Set([...recentLikes.map((l) => l.postId), ...recentBookmarks.map((b) => b.postId)])
      );
      if (signalIds.length) {
        const signalPosts = await Post.find({ _id: { $in: signalIds } })
          .select("tags authorId")
          .lean();
        signalPosts.forEach((sp) => {
          (sp.tags || []).forEach((t) => preferredTags.add(searchService.normalizeHashtag(t)));
          if (sp.authorId) interactedCreators.add(sp.authorId.toString());
        });
      }
    }

    const excludedAuthors = [...blockedIds, ...restrictedIds, ...mutedAccounts];
    const filter = {
      ...getPublicPostQuery(),
      ...(excludedAuthors.length ? { authorId: { $nin: excludedAuthors } } : {}),
      ...(hiddenPostIds.length ? { _id: { $nin: hiddenPostIds } } : {}),
    };
    if (q) {
      const escaped = escapeRegex(String(q).trim());
      const tagQ = searchService.normalizeHashtag(q);
      filter.$and = [
        {
          $or: [
            { content: { $regex: escaped, $options: "i" } },
            { location: { $regex: escaped, $options: "i" } },
            ...(tagQ ? [{ tags: { $elemMatch: { $regex: `^#?${escapeRegex(tagQ)}$`, $options: "i" } } }] : []),
          ],
        },
      ];
    }
    if (location && String(location).trim()) {
      filter.location = { $regex: escapeRegex(String(location).trim()), $options: "i" };
    }
    if (category !== "for-you") {
      filter.tags = { $elemMatch: { $regex: `^#?${escapeRegex(String(category))}$`, $options: "i" } };
    }

    const posts = await Post.find(filter)
      .sort({ createdAt: -1 })
      .limit(120)
      .populate({
        path: "authorId",
        select: "username fullName avatar emailVerified isActive isPrivate isSuspended",
        match: { emailVerified: true, isActive: true, isPrivate: false, isSuspended: { $ne: true } },
      })
      .lean();
    let visiblePosts = posts.filter((post) => {
      if (!post.authorId) return false;
      if (mutedWords.length > 0) {
        const text = `${post.content || ""} ${(post.tags || []).join(" ")}`.toLowerCase();
        if (mutedWords.some((w) => text.includes(w))) return false;
      }
      if (view === "photos") return post.media?.some((media) => media.type === "image");
      if (view === "reels") return post.media?.some((media) => media.type === "video");
      return true;
    });

    if (sort === "trending") {
      visiblePosts.sort((a, b) => {
        if (category === "for-you" && userId) {
          return (
            computePersonalizedExploreScore(b, { followingSet, preferredTags, interactedCreators }) -
            computePersonalizedExploreScore(a, { followingSet, preferredTags, interactedCreators })
          );
        }
        return computeTrendingScore(b) - computeTrendingScore(a);
      });
      visiblePosts = applyCreatorDiversity(visiblePosts, 2);
    }

    const start = (safePage - 1) * safeLimit;
    const pagedPosts = visiblePosts.slice(start, start + safeLimit);
    const interactions = await getPostInteractions(pagedPosts, userId);

    return res.json({
      success: true,
      category,
      view,
      page: safePage,
      hasMore: start + pagedPosts.length < visiblePosts.length,
      count: pagedPosts.length,
      items: pagedPosts.map((post) => mapPost(post, interactions)),
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/topics", async (req, res, next) => {
  try {
    const cacheKey = "explore:topics:v1";
    const cached = await redis.get(cacheKey).catch(() => null);
    if (cached) {
      return res.json({ success: true, topics: JSON.parse(cached) });
    }
    const hashtags = await searchService.searchHashtags("", { limit: 12 });
    const topics = hashtags
      .filter((h) => h.postsCount >= 1)
      .map((h) => ({
        id: h.tag,
        label: h.tag.charAt(0).toUpperCase() + h.tag.slice(1),
        postsCount: h.postsCount,
      }));
    await redis.set(cacheKey, JSON.stringify(topics), "EX", 60).catch(() => {});
    return res.json({ success: true, topics });
  } catch (error) {
    return next(error);
  }
});

router.get("/hashtags/:tag", async (req, res, next) => {
  try {
    const userId = req.user?._id || req.user?.id;
    const detail = await searchService.getHashtagDetail(req.params.tag, userId, {
      page: req.query.page,
      limit: req.query.limit,
      sort: req.query.sort,
    });
    return res.json({ success: true, ...detail });
  } catch (error) {
    return next(error);
  }
});

router.post("/feedback", authenticate, async (req, res, next) => {
  try {
    const userId = req.user?._id || req.user?.id;
    const { action, postId, creatorId, tag } = req.body || {};
    if (!["not_interested", "hide_post", "hide_creator", "mute_hashtag"].includes(action)) {
      return res.status(400).json({ success: false, message: "Invalid feedback action" });
    }

    if ((action === "not_interested" || action === "hide_post") && mongoose.isValidObjectId(postId)) {
      await User.findByIdAndUpdate(userId, {
        $addToSet: { "contentSettings.hiddenPostIds": postId },
      });
      return res.json({ success: true, action, postId });
    }

    if (action === "hide_creator" && mongoose.isValidObjectId(creatorId)) {
      if (creatorId.toString() === userId.toString()) {
        return res.status(400).json({ success: false, message: "Cannot hide yourself" });
      }
      await User.findByIdAndUpdate(userId, {
        $addToSet: { "contentSettings.mutedAccounts": creatorId },
      });
      return res.json({ success: true, action, creatorId });
    }

    if (action === "mute_hashtag" && tag) {
      const clean = searchService.normalizeHashtag(tag);
      if (!clean) {
        return res.status(400).json({ success: false, message: "Invalid hashtag" });
      }
      await User.findByIdAndUpdate(userId, {
        $addToSet: { "contentSettings.mutedWords": clean },
      });
      return res.json({ success: true, action, tag: clean });
    }

    return res.status(400).json({ success: false, message: "Missing target for feedback action" });
  } catch (error) {
    return next(error);
  }
});

router.get("/sidebar", async (req, res, next) => {
  try {
    const userId = req.user?._id || req.user?.id;
    let blockedIds = [];
    let mutedAccounts = [];
    let followingSet = new Set();
    if (userId && mongoose.isValidObjectId(userId)) {
      const [blocks, viewerDoc, follows] = await Promise.all([
        Block.find({ $or: [{ blockerId: userId }, { blockedId: userId }] })
          .select("blockerId blockedId")
          .lean(),
        User.findById(userId).select("contentSettings.mutedAccounts").lean(),
        Follow.find({ followerId: userId }).select("followingId").lean(),
      ]);
      blockedIds = blocks.map((b) =>
        b.blockerId.toString() === userId.toString() ? b.blockedId : b.blockerId
      );
      mutedAccounts = viewerDoc?.contentSettings?.mutedAccounts || [];
      follows.forEach((f) => followingSet.add(f.followingId.toString()));
    }

    const creatorIds = await Post.distinct("authorId", getPublicPostQuery());
    const [users, trendingHashtags] = await Promise.all([
      User.find({
        _id: {
          $in: creatorIds,
          $nin: [...blockedIds, ...mutedAccounts, ...Array.from(followingSet), ...(userId ? [userId] : [])],
        },
        isActive: true,
        isSuspended: { $ne: true },
        emailVerified: true,
        isPrivate: false,
      })
        .select("_id username fullName avatar followersCount emailVerified")
        .sort({ followersCount: -1, createdAt: -1 })
        .limit(5)
        .lean(),
      searchService.searchHashtags("", { limit: 8 }),
    ]);

    const follows = userId && users.length
      ? await Follow.find({
          followerId: userId,
          followingId: { $in: users.map((person) => person._id) },
        }).select("followingId").lean()
      : [];
    const followingIds = new Set(follows.map((follow) => follow.followingId.toString()));

    return res.json({
      success: true,
      audioTrends: [],
      communities: [],
      trendingHashtags,
      creators: users.map((person) => ({
        id: person._id.toString(),
        username: person.username,
        name: person.fullName || person.username,
        avatar: person.avatar || "/default-avatar.svg",
        fallback: "/default-avatar.svg",
        isVerified: Boolean(person.emailVerified),
        isFollowing: followingIds.has(person._id.toString()),
        followersCount: person.followersCount || 0,
      })),
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/posts/:postId", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.postId)) {
      return res.status(404).json({ success: false, message: "Explore item not found" });
    }
    const [post] = await Post.find({ _id: req.params.postId, ...getPublicPostQuery() })
      .populate({
        path: "authorId",
        select: "username fullName avatar emailVerified isActive isPrivate",
        match: { emailVerified: true, isActive: true, isPrivate: false },
      })
      .lean();
    if (!post?.authorId) {
      return res.status(404).json({ success: false, message: "Explore item not found" });
    }
    const userId = req.user?._id || req.user?.id;
    const interactions = await getPostInteractions([post], userId);
    return res.json({ success: true, post: mapPost(post, interactions) });
  } catch (error) {
    return next(error);
  }
});

router.post(
  "/posts/:postId/bookmark",
  authenticate,
  rateLimit("bookmark", 40, 60),
  async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.postId)) {
      return res.status(404).json({ success: false, message: "Post not found" });
    }
    const post = await Post.findOne({
      _id: req.params.postId,
      ...getPublicPostQuery(),
    }).select("_id authorId visibility isDeleted");
    if (
      !post ||
      !(await postService.canViewPost(post, req.user._id || req.user.id))
    ) return res.status(404).json({ success: false, message: "Post not found" });
    const userId = req.user._id || req.user.id;
    const existing = await Bookmark.findOne({ userId, postId: post._id }).select("_id");
    if (existing) {
      await Bookmark.deleteOne({ _id: existing._id });
      return res.json({ success: true, isSaved: false });
    }
    await Bookmark.create({ userId, postId: post._id });
    return res.json({ success: true, isSaved: true });
  } catch (error) {
    if (error.code === 11000) return res.status(200).json({ success: true, isSaved: true });
    return next(error);
  }
  },
);

router.post(
  "/posts/:postId/comments",
  authenticate,
  rateLimit("comment", 20, 60),
  async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.postId)) {
      return res.status(404).json({ success: false, message: "Post not found" });
    }
    const content = String(req.body.text || "").trim();
    if (!content) return res.status(400).json({ success: false, message: "Comment text is required" });
    const comment = await commentService.addComment({
      postId: req.params.postId,
      userId: req.user._id || req.user.id,
      content,
    });
    const [post, comments] = await Promise.all([
      Post.findById(req.params.postId).select("commentsCount").lean(),
      commentService.getCommentsByPost(
        req.params.postId,
        1,
        20,
        req.user._id || req.user.id,
      ),
    ]);
    return res.status(201).json({
      success: true,
      comment: mapComment(comment),
      commentsCount: post?.commentsCount || 0,
      comments: comments.filter((item) => item.userId).map(mapComment),
    });
  } catch (error) {
    return next(error);
  }
  },
);

router.post(
  "/creators/:creatorId/follow",
  authenticate,
  rateLimit("follow", 30, 60),
  async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.creatorId)) {
      return res.status(404).json({ success: false, message: "Creator not found" });
    }
    const creator = await User.findOne({
      _id: req.params.creatorId,
      isActive: true,
      emailVerified: true,
      isPrivate: false,
    }).select("_id");
    if (!creator) return res.status(404).json({ success: false, message: "Creator not found" });
    const result = await followService.toggleFollowUser(req.user._id || req.user.id, creator._id);
    return res.json({
      success: true,
      isFollowing: result.following,
      followersCount: result.followerCount,
      },
    );
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
