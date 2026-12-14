const mongoose = require("mongoose");
const Reaction = require("./reaction.model");
const { REACTION_TYPES } = require("./reaction.model");
const Share = require("./share.model");
const Post = require("../posts/post.model");
const Comment = require("../comments/comment.model");
const Story = require("../stories/story.model");
const User = require("../users/user.model");
const Follow = require("../follows/follow.model");
const Block = require("../users/block.model");
const { canViewPost } = require("../posts/post.service");
const notifService = require("../notifications/notification.service");
const messageService = require("../messages/message.service");
const { getIO } = require("../../config/socket");

const sanitizeText = (input = "") =>
  String(input)
    .replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script>/gi, "")
    .replace(/<[^>]+>/g, "")
    .trim();

const extractHashtags = (text = "") => {
  const matches = String(text).match(/#([a-zA-Z0-9_]{1,50})/g) || [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase())));
};

const extractMentionUsernames = (text = "") => {
  const matches = String(text).match(/@([a-zA-Z0-9_.]{2,30})/g) || [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase())));
};

const isBlockedBetween = async (userA, userB) => {
  if (!userA || !userB || String(userA) === String(userB)) return false;
  return Boolean(
    await Block.exists({
      $or: [
        { blockerId: userA, blockedId: userB },
        { blockerId: userB, blockedId: userA },
      ],
    })
  );
};

const getBlockedSet = async (viewerId) => {
  if (!viewerId || !mongoose.isValidObjectId(viewerId)) return new Set();
  const blocks = await Block.find({
    $or: [{ blockerId: viewerId }, { blockedId: viewerId }],
  })
    .select("blockerId blockedId")
    .lean();
  const uid = String(viewerId);
  return new Set(
    blocks.map((b) => (String(b.blockerId) === uid ? String(b.blockedId) : String(b.blockerId)))
  );
};

const resolveMentions = async (usernames, actorId) => {
  if (!usernames.length) return [];
  const users = await User.find({ username: { $in: usernames }, isActive: true })
    .select("_id username isPrivate")
    .lean();
  if (!users.length) return [];
  const blockedSet = await getBlockedSet(actorId);
  return users
    .filter((u) => !blockedSet.has(String(u._id)))
    .map((u) => u._id);
};

const resolveTarget = async (targetType, targetId, viewerId = null) => {
  if (!mongoose.isValidObjectId(targetId)) {
    const err = new Error("Invalid target ID");
    err.statusCode = 400;
    throw err;
  }

  if (targetType === "Post" || targetType === "Reel") {
    const post = await Post.findById(targetId);
    if (!post || post.isDeleted) {
      const err = new Error(`${targetType} not found`);
      err.statusCode = 404;
      throw err;
    }
    const ownerId = post.authorId.toString();
    if (viewerId && (await isBlockedBetween(viewerId, ownerId))) {
      const err = new Error("You cannot interact with this content");
      err.statusCode = 403;
      throw err;
    }
    if (!(await canViewPost(post, viewerId))) {
      const err = new Error(`${targetType} not found`);
      err.statusCode = 404;
      throw err;
    }
    return { target: post, ownerId, Model: Post };
  }

  if (targetType === "Comment") {
    const comment = await Comment.findById(targetId);
    if (!comment || comment.isDeleted) {
      const err = new Error("Comment not found");
      err.statusCode = 404;
      throw err;
    }
    const ownerId = comment.userId.toString();
    if (viewerId && (await isBlockedBetween(viewerId, ownerId))) {
      const err = new Error("You cannot interact with this comment");
      err.statusCode = 403;
      throw err;
    }
    return { target: comment, ownerId, Model: Comment };
  }

  if (targetType === "Story") {
    const story = await Story.findOne({
      _id: targetId,
      isActive: true,
      expiresAt: { $gt: new Date() },
    });
    if (!story) {
      const err = new Error("Story not found or expired");
      err.statusCode = 404;
      throw err;
    }
    const ownerId = story.authorId.toString();
    if (viewerId && (await isBlockedBetween(viewerId, ownerId))) {
      const err = new Error("You cannot interact with this story");
      err.statusCode = 403;
      throw err;
    }
    return { target: story, ownerId, Model: Story };
  }

  const err = new Error("Unsupported target type");
  err.statusCode = 400;
  throw err;
};

const emitEngagementEvent = (targetType, targetId, event, payload) => {
  try {
    const io = getIO();
    if (!io) return;
    io.to(`engagement:${targetType}:${targetId}`).emit(event, payload);
    if (targetType === "Post") {
      io.to(`post:${targetId}`).emit(event, payload);
    }
  } catch {}
};

// ─── 1. Reactions (Likes & Multi-Reactions) ──────────────────────────────────
const toggleReaction = async ({ userId, targetType, targetId, reactionType = "like" }) => {
  if (!REACTION_TYPES.includes(reactionType)) {
    const err = new Error("Invalid reaction type");
    err.statusCode = 400;
    throw err;
  }

  const { target, ownerId, Model } = await resolveTarget(targetType, targetId, userId);
  const existing = await Reaction.findOne({ userId, targetType, targetId });

  let action = "added";
  let currentReaction = reactionType;

  if (!existing) {
    try {
      await Reaction.create({ userId, targetType, targetId, reactionType });
      const inc =
        targetType === "Post" || targetType === "Reel"
          ? { likesCount: 1, [`reactionCounts.${reactionType}`]: 1 }
          : { likesCount: 1 };
      await Model.updateOne({ _id: targetId }, { $inc: inc });
    } catch (err) {
      if (err.code !== 11000) throw err;
    }
  } else if (existing.reactionType === reactionType) {
    const removed = await Reaction.findOneAndDelete({ _id: existing._id });
    if (removed) {
      action = "removed";
      currentReaction = null;
      await Model.updateOne(
        { _id: targetId, likesCount: { $gt: 0 } },
        { $inc: { likesCount: -1 } }
      );
      if (targetType === "Post" || targetType === "Reel") {
        await Model.updateOne(
          { _id: targetId, [`reactionCounts.${reactionType}`]: { $gt: 0 } },
          { $inc: { [`reactionCounts.${reactionType}`]: -1 } }
        );
      }
    }
  } else {
    const oldType = existing.reactionType;
    existing.reactionType = reactionType;
    await existing.save();
    action = "switched";
    currentReaction = reactionType;
    if (targetType === "Post" || targetType === "Reel") {
      await Model.updateOne(
        { _id: targetId, [`reactionCounts.${oldType}`]: { $gt: 0 } },
        { $inc: { [`reactionCounts.${oldType}`]: -1 } }
      );
      await Model.updateOne(
        { _id: targetId },
        { $inc: { [`reactionCounts.${reactionType}`]: 1 } }
      );
    }
  }

  const updated = await Model.findById(targetId).select("likesCount reactionCounts").lean();
  const likesCount = updated?.likesCount || 0;
  const reactionCounts = updated?.reactionCounts || {};

  const payload = {
    targetType,
    targetId: String(targetId),
    actorId: String(userId),
    action,
    reactionType: currentReaction,
    likesCount,
    reactionCounts,
  };
  emitEngagementEvent(targetType, targetId, "engagement:reaction_updated", payload);

  if (action === "added" && ownerId !== String(userId)) {
    const notifType = targetType === "Comment" ? "COMMENT_LIKE" : "LIKE";
    await notifService
      .createNotification({
        recipientId: ownerId,
        actorId: userId,
        type: notifType,
        entityId: targetId,
        meta: { reactionType: currentReaction, targetType },
      })
      .catch(() => {});
  }

  return {
    liked: Boolean(currentReaction),
    reactionType: currentReaction,
    likesCount,
    reactionCounts,
  };
};

const getReactionsList = async ({
  targetType,
  targetId,
  viewerId = null,
  reactionType = "",
  cursor = null,
  limit = 20,
}) => {
  const { target, ownerId } = await resolveTarget(targetType, targetId, viewerId);
  const isOwner = viewerId && String(viewerId) === ownerId;
  if (target.hideLikesCount && !isOwner) {
    return {
      hidden: true,
      totalCount: null,
      users: [],
      nextCursor: null,
      hasMore: false,
    };
  }

  const safeLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 20));
  const blockedSet = await getBlockedSet(viewerId);

  const filter = {
    targetType,
    targetId,
    ...(reactionType && REACTION_TYPES.includes(reactionType) ? { reactionType } : {}),
    ...(blockedSet.size ? { userId: { $nin: Array.from(blockedSet) } } : {}),
    ...(cursor ? { createdAt: { $lt: new Date(cursor) } } : {}),
  };

  const docs = await Reaction.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(safeLimit + 1)
    .populate("userId", "username fullName avatar emailVerified isActive")
    .lean();

  const hasMore = docs.length > safeLimit;
  const slice = hasMore ? docs.slice(0, safeLimit) : docs;
  const active = slice.filter((d) => d.userId && d.userId.isActive !== false);

  let followingSet = new Set();
  if (viewerId && active.length) {
    const follows = await Follow.find({
      followerId: viewerId,
      followingId: { $in: active.map((a) => a.userId._id) },
    })
      .select("followingId")
      .lean();
    followingSet = new Set(follows.map((f) => String(f.followingId)));
  }

  const users = active
    .map((d) => ({
      id: String(d.userId._id),
      username: d.userId.username,
      fullName: d.userId.fullName || d.userId.username,
      avatar: d.userId.avatar || "/default-avatar.svg",
      isVerified: Boolean(d.userId.emailVerified),
      reactionType: d.reactionType,
      isFollowing: followingSet.has(String(d.userId._id)),
      reactedAt: d.createdAt,
    }))
    .sort((a, b) => Number(b.isFollowing) - Number(a.isFollowing));

  return {
    hidden: false,
    totalCount: target.likesCount || 0,
    reactionCounts: target.reactionCounts || {},
    users,
    hasMore,
    nextCursor: hasMore ? slice[slice.length - 1].createdAt : null,
  };
};

// ─── 2. Threaded Comments ────────────────────────────────────────────────────
const checkCommentPermission = async (post, userId, ownerId) => {
  if (post.commentsDisabled) {
    const err = new Error("Comments are turned off for this content");
    err.statusCode = 403;
    throw err;
  }
  const mode = post.commentFilterMode || "everyone";
  if (String(userId) === ownerId || mode === "everyone") return;
  if (mode === "none") {
    const err = new Error("Only the creator can comment on this content");
    err.statusCode = 403;
    throw err;
  }
  if (mode === "followers") {
    const isFollower = await Follow.exists({ followerId: userId, followingId: ownerId });
    if (!isFollower) {
      const err = new Error("Only followers can comment on this content");
      err.statusCode = 403;
      throw err;
    }
  } else if (mode === "following") {
    const isFollowedByOwner = await Follow.exists({ followerId: ownerId, followingId: userId });
    if (!isFollowedByOwner) {
      const err = new Error("Only accounts the creator follows can comment");
      err.statusCode = 403;
      throw err;
    }
  }
};

const formatCommentDoc = (doc, reactionMap = new Map(), replies = []) => {
  const authorObj = doc.userId && typeof doc.userId === "object" ? doc.userId : {};
  const idStr = String(doc._id);
  const myReaction = reactionMap.get(idStr) || null;
  return {
    id: idStr,
    _id: idStr,
    targetType: doc.targetType || "Post",
    targetId: String(doc.targetId || doc.postId),
    postId: String(doc.postId),
    parentCommentId: doc.parentCommentId ? String(doc.parentCommentId) : null,
    rootCommentId: doc.rootCommentId ? String(doc.rootCommentId) : null,
    replyToUserId: doc.replyToUserId ? String(doc.replyToUserId) : null,
    content: doc.isDeleted ? "[Comment deleted]" : doc.content,
    media: doc.isDeleted ? null : doc.media?.url ? doc.media : null,
    isPinned: Boolean(doc.isPinned),
    isEdited: Boolean(doc.isEdited),
    editedAt: doc.editedAt || null,
    isDeleted: Boolean(doc.isDeleted),
    isHiddenByAuthor: Boolean(doc.isHidden),
    likesCount: doc.likesCount || 0,
    repliesCount: doc.repliesCount || 0,
    userReaction: myReaction,
    hasLiked: Boolean(myReaction),
    author: {
      id: authorObj._id ? String(authorObj._id) : String(doc.userId),
      username: authorObj.username || "user",
      fullName: authorObj.fullName || authorObj.username || "User",
      avatar: authorObj.avatar || "/default-avatar.svg",
      isVerified: Boolean(authorObj.emailVerified),
    },
    replies,
    createdAt: doc.createdAt,
  };
};

const createComment = async ({
  userId,
  targetType = "Post",
  targetId,
  content = "",
  parentCommentId = null,
  replyToUserId = null,
  media = null,
}) => {
  const cleanContent = sanitizeText(content);
  if (!cleanContent && !media?.url) {
    const err = new Error("Comment content is required");
    err.statusCode = 400;
    throw err;
  }
  if (cleanContent.length > 2200) {
    const err = new Error("Comment cannot exceed 2200 characters");
    err.statusCode = 400;
    throw err;
  }

  const { target, ownerId } = await resolveTarget(targetType, targetId, userId);
  await checkCommentPermission(target, userId, ownerId);

  const antiSpamService = require("../security/anti-spam.service");
  await antiSpamService.screenContent({
    userId,
    text: cleanContent,
    actionType: "comment",
  });
  const ownerDoc = await User.findById(ownerId).select("hiddenWords").lean();
  const autoHiddenByWords = antiSpamService.containsHiddenWords(
    cleanContent,
    ownerDoc?.hiddenWords || []
  );

  let rootCommentId = null;
  let parentDoc = null;
  if (parentCommentId) {
    if (!mongoose.isValidObjectId(parentCommentId)) {
      const err = new Error("Invalid parent comment ID");
      err.statusCode = 400;
      throw err;
    }
    parentDoc = await Comment.findOne({ _id: parentCommentId, postId: targetId, isDeleted: { $ne: true } });
    if (!parentDoc) {
      const err = new Error("Parent comment not found");
      err.statusCode = 404;
      throw err;
    }
    rootCommentId = parentDoc.rootCommentId || parentDoc._id;
  }

  const hashtags = extractHashtags(cleanContent);
  const mentionNames = extractMentionUsernames(cleanContent);
  const mentions = await resolveMentions(mentionNames, userId);

  const created = await Comment.create({
    postId: targetId,
    targetType,
    targetId,
    userId,
    content: cleanContent || " ",
    media: media?.url ? media : undefined,
    parentCommentId: parentCommentId || null,
    rootCommentId,
    replyToUserId: replyToUserId && mongoose.isValidObjectId(replyToUserId) ? replyToUserId : null,
    mentions,
    hashtags,
    isHiddenByAuthor: autoHiddenByWords,
  });

  await Post.updateOne({ _id: targetId }, { $inc: { commentsCount: 1 } });
  if (parentDoc) {
    await Comment.updateOne(
      { _id: parentDoc._id },
      { $inc: { repliesCount: 1, score: 2 } }
    );
    if (rootCommentId && String(rootCommentId) !== String(parentDoc._id)) {
      await Comment.updateOne({ _id: rootCommentId }, { $inc: { repliesCount: 1, score: 1 } });
    }
  }

  const populated = await Comment.findById(created._id)
    .populate("userId", "username fullName avatar emailVerified")
    .lean();
  const formatted = formatCommentDoc(populated);

  emitEngagementEvent(targetType, targetId, "engagement:comment_added", {
    targetType,
    targetId: String(targetId),
    actorId: String(userId),
    comment: formatted,
  });

  // Notifications: owner, parent author, mentions
  if (ownerId !== String(userId)) {
    await notifService
      .createNotification({
        recipientId: ownerId,
        actorId: userId,
        type: parentDoc ? "REPLY" : "COMMENT",
        entityId: targetId,
        commentId: created._id,
        meta: { preview: cleanContent.slice(0, 80) },
      })
      .catch(() => {});
  }
  if (parentDoc && String(parentDoc.userId) !== String(userId) && String(parentDoc.userId) !== ownerId) {
    await notifService
      .createNotification({
        recipientId: parentDoc.userId,
        actorId: userId,
        type: "REPLY",
        entityId: targetId,
        commentId: created._id,
        meta: { preview: cleanContent.slice(0, 80) },
      })
      .catch(() => {});
  }
  for (const mId of mentions) {
    if (String(mId) !== String(userId) && String(mId) !== ownerId) {
      await notifService
        .createNotification({
          recipientId: mId,
          actorId: userId,
          type: "MENTION",
          entityId: targetId,
          commentId: created._id,
        })
        .catch(() => {});
    }
  }

  return formatted;
};

const getComments = async ({
  targetType = "Post",
  targetId,
  viewerId = null,
  sort = "top",
  cursor = null,
  limit = 20,
}) => {
  const { ownerId } = await resolveTarget(targetType, targetId, viewerId);
  const safeLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 20));
  const blockedSet = await getBlockedSet(viewerId);
  const isOwner = viewerId && String(viewerId) === ownerId;

  const filter = {
    postId: targetId,
    parentCommentId: null,
    ...(blockedSet.size ? { userId: { $nin: Array.from(blockedSet) } } : {}),
    ...(cursor ? { createdAt: { $lt: new Date(cursor) } } : {}),
  };

  if (!isOwner) {
    filter.$or = [
      { isHidden: { $ne: true } },
      ...(viewerId ? [{ userId: viewerId }] : []),
    ];
  }

  const sortSpec =
    sort === "oldest"
      ? { isPinned: -1, createdAt: 1 }
      : sort === "newest"
      ? { isPinned: -1, createdAt: -1 }
      : { isPinned: -1, score: -1, likesCount: -1, createdAt: -1 };

  const docs = await Comment.find(filter)
    .sort(sortSpec)
    .limit(safeLimit + 1)
    .populate("userId", "username fullName avatar emailVerified")
    .lean();

  const hasMore = docs.length > safeLimit;
  const slice = hasMore ? docs.slice(0, safeLimit) : docs;
  const commentIds = slice.map((c) => c._id);

  const [myReactions, previewReplies] = await Promise.all([
    viewerId && commentIds.length
      ? Reaction.find({ userId: viewerId, targetType: "Comment", targetId: { $in: commentIds } })
          .select("targetId reactionType")
          .lean()
      : [],
    commentIds.length
      ? Comment.find({
          parentCommentId: { $in: commentIds },
          isDeleted: { $ne: true },
          ...(blockedSet.size ? { userId: { $nin: Array.from(blockedSet) } } : {}),
        })
          .sort({ createdAt: 1 })
          .populate("userId", "username fullName avatar emailVerified")
          .lean()
      : [],
  ]);

  const reactionMap = new Map(myReactions.map((r) => [String(r.targetId), r.reactionType]));
  const repliesByParent = new Map();
  for (const r of previewReplies) {
    const pid = String(r.parentCommentId);
    const list = repliesByParent.get(pid) || [];
    if (list.length < 2) {
      list.push(formatCommentDoc(r));
      repliesByParent.set(pid, list);
    }
  }

  const comments = slice.map((c) =>
    formatCommentDoc(c, reactionMap, repliesByParent.get(String(c._id)) || [])
  );

  return {
    comments,
    hasMore,
    nextCursor: hasMore ? slice[slice.length - 1].createdAt : null,
  };
};

const getReplies = async ({ commentId, viewerId = null, cursor = null, limit = 20 }) => {
  if (!mongoose.isValidObjectId(commentId)) {
    const err = new Error("Invalid comment ID");
    err.statusCode = 400;
    throw err;
  }
  const safeLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 20));
  const blockedSet = await getBlockedSet(viewerId);
  const filter = {
    $or: [{ parentCommentId: commentId }, { rootCommentId: commentId }],
    ...(blockedSet.size ? { userId: { $nin: Array.from(blockedSet) } } : {}),
    ...(cursor ? { createdAt: { $gt: new Date(cursor) } } : {}),
  };

  const docs = await Comment.find(filter)
    .sort({ createdAt: 1 })
    .limit(safeLimit + 1)
    .populate("userId", "username fullName avatar emailVerified")
    .lean();

  const hasMore = docs.length > safeLimit;
  const slice = hasMore ? docs.slice(0, safeLimit) : docs;
  return {
    replies: slice.map((r) => formatCommentDoc(r)),
    hasMore,
    nextCursor: hasMore ? slice[slice.length - 1].createdAt : null,
  };
};

const editComment = async ({ commentId, userId, content }) => {
  const clean = sanitizeText(content);
  if (!clean || clean.length > 2200) {
    const err = new Error("Comment must be between 1 and 2200 characters");
    err.statusCode = 400;
    throw err;
  }
  const comment = await Comment.findOne({ _id: commentId, isDeleted: { $ne: true } });
  if (!comment) {
    const err = new Error("Comment not found");
    err.statusCode = 404;
    throw err;
  }
  if (String(comment.userId) !== String(userId)) {
    const err = new Error("Not authorized to edit this comment");
    err.statusCode = 403;
    throw err;
  }

  comment.content = clean;
  comment.isEdited = true;
  comment.editedAt = new Date();
  comment.hashtags = extractHashtags(clean);
  comment.mentions = await resolveMentions(extractMentionUsernames(clean), userId);
  await comment.save();

  const populated = await Comment.findById(comment._id)
    .populate("userId", "username fullName avatar emailVerified")
    .lean();
  const formatted = formatCommentDoc(populated);

  emitEngagementEvent(comment.targetType || "Post", comment.postId, "engagement:comment_updated", {
    targetType: comment.targetType || "Post",
    targetId: String(comment.postId),
    actorId: String(userId),
    comment: formatted,
  });

  return formatted;
};

const deleteComment = async ({ commentId, userId }) => {
  const comment = await Comment.findById(commentId);
  if (!comment) {
    const err = new Error("Comment not found");
    err.statusCode = 404;
    throw err;
  }
  const post = await Post.findById(comment.postId).select("authorId").lean();
  const isAuthor = String(comment.userId) === String(userId);
  const isPostOwner = post && String(post.authorId) === String(userId);
  if (!isAuthor && !isPostOwner) {
    const err = new Error("Not authorized to delete this comment");
    err.statusCode = 403;
    throw err;
  }

  let softDeleted = false;
  if ((comment.repliesCount || 0) > 0) {
    comment.isDeleted = true;
    comment.content = "[Comment deleted]";
    comment.media = undefined;
    await comment.save();
    softDeleted = true;
  } else {
    await Comment.deleteOne({ _id: comment._id });
    await Post.updateOne(
      { _id: comment.postId, commentsCount: { $gt: 0 } },
      { $inc: { commentsCount: -1 } }
    );
    if (comment.parentCommentId) {
      await Comment.updateOne(
        { _id: comment.parentCommentId, repliesCount: { $gt: 0 } },
        { $inc: { repliesCount: -1 } }
      );
    }
  }

  emitEngagementEvent(comment.targetType || "Post", comment.postId, "engagement:comment_deleted", {
    targetType: comment.targetType || "Post",
    targetId: String(comment.postId),
    actorId: String(userId),
    commentId: String(comment._id),
    softDeleted,
  });

  return { deleted: true, softDeleted, commentId: String(comment._id) };
};

const pinComment = async ({ commentId, userId }) => {
  const comment = await Comment.findOne({ _id: commentId, parentCommentId: null, isDeleted: { $ne: true } });
  if (!comment) {
    const err = new Error("Top-level comment not found");
    err.statusCode = 404;
    throw err;
  }
  const post = await Post.findById(comment.postId).select("authorId").lean();
  if (!post || String(post.authorId) !== String(userId)) {
    const err = new Error("Only the content owner can pin comments");
    err.statusCode = 403;
    throw err;
  }

  if (!comment.isPinned) {
    const pinnedCount = await Comment.countDocuments({
      postId: comment.postId,
      parentCommentId: null,
      isPinned: true,
    });
    if (pinnedCount >= 3) {
      const err = new Error("Maximum of 3 pinned comments reached");
      err.statusCode = 400;
      throw err;
    }
    comment.isPinned = true;
  } else {
    comment.isPinned = false;
  }
  await comment.save();

  emitEngagementEvent(comment.targetType || "Post", comment.postId, "engagement:comment_pinned", {
    targetType: comment.targetType || "Post",
    targetId: String(comment.postId),
    actorId: String(userId),
    commentId: String(comment._id),
    isPinned: comment.isPinned,
  });

  return { commentId: String(comment._id), isPinned: comment.isPinned };
};

const hideComment = async ({ commentId, userId }) => {
  const comment = await Comment.findById(commentId);
  if (!comment) {
    const err = new Error("Comment not found");
    err.statusCode = 404;
    throw err;
  }
  const post = await Post.findById(comment.postId).select("authorId").lean();
  if (!post || String(post.authorId) !== String(userId)) {
    const err = new Error("Only the content owner can hide comments");
    err.statusCode = 403;
    throw err;
  }
  comment.isHidden = !comment.isHidden;
  await comment.save();
  return { commentId: String(comment._id), isHiddenByAuthor: comment.isHidden };
};

// ─── 3. Shares & Reposts ─────────────────────────────────────────────────────
const createShare = async ({
  userId,
  targetType = "Post",
  targetId,
  shareChannel,
  quoteText = "",
  recipientIds = [],
}) => {
  const { target, ownerId } = await resolveTarget(targetType, targetId, userId);
  const cleanQuote = sanitizeText(quoteText).slice(0, 500);

  if (shareChannel === "repost_feed") {
    const existingRepost = await Share.findOne({
      userId,
      targetType,
      targetId,
      shareChannel: "repost_feed",
    }).lean();
    if (existingRepost) {
      const err = new Error("You have already reposted this content");
      err.statusCode = 409;
      throw err;
    }
  }

  let repostPost = null;
  if (shareChannel === "repost_feed" || shareChannel === "quote_repost") {
    repostPost = await Post.create({
      authorId: userId,
      content: cleanQuote || target.content || "",
      media: target.media || [],
      repostOf: targetId,
      visibility: "public",
    });
    await Post.updateOne({ _id: targetId }, { $inc: { repostsCount: 1 } });
  }

  if (shareChannel === "dm") {
    const uniqueRecipients = Array.from(new Set((recipientIds || []).map(String))).slice(0, 10);
    if (!uniqueRecipients.length) {
      const err = new Error("At least one recipient is required for DM share");
      err.statusCode = 400;
      throw err;
    }
    const preview = cleanQuote
      ? `${cleanQuote}\n\nShared post: /post/${targetId}`
      : `Shared a ${targetType.toLowerCase()}: /post/${targetId}`;
    for (const rid of uniqueRecipients) {
      try {
        const conv = await messageService.getOrCreateDirectConversation(userId, rid);
        await messageService.sendMessage(conv.id || conv._id, userId, {
          text: preview,
          type: "post_share",
          mediaUrl: target.media?.[0]?.url || null,
        });
      } catch {}
    }
  }

  const share = await Share.create({
    userId,
    targetType,
    targetId,
    shareChannel,
    quoteText: cleanQuote,
    recipientIds: shareChannel === "dm" ? recipientIds.slice(0, 10) : [],
    repostPostId: repostPost?._id || null,
  });

  await Post.updateOne({ _id: targetId }, { $inc: { sharesCount: 1 } });
  const updated = await Post.findById(targetId).select("sharesCount repostsCount").lean();

  emitEngagementEvent(targetType, targetId, "engagement:share_updated", {
    targetType,
    targetId: String(targetId),
    actorId: String(userId),
    shareChannel,
    sharesCount: updated?.sharesCount || 0,
    repostsCount: updated?.repostsCount || 0,
  });

  if ((shareChannel === "repost_feed" || shareChannel === "quote_repost") && ownerId !== String(userId)) {
    await notifService
      .createNotification({
        recipientId: ownerId,
        actorId: userId,
        type: "LIKE",
        entityId: targetId,
        meta: { context: "repost", shareChannel },
      })
      .catch(() => {});
  }

  return {
    share,
    repostPostId: repostPost ? String(repostPost._id) : null,
    shareUrl:
      shareChannel === "external_link"
        ? `/post/${targetId}?utm_source=staple_share`
        : null,
    sharesCount: updated?.sharesCount || 0,
    repostsCount: updated?.repostsCount || 0,
  };
};

const undoRepost = async ({ userId, targetType = "Post", targetId }) => {
  const existing = await Share.findOneAndDelete({
    userId,
    targetType,
    targetId,
    shareChannel: "repost_feed",
  });
  if (!existing) {
    const err = new Error("Repost not found");
    err.statusCode = 404;
    throw err;
  }
  if (existing.repostPostId) {
    await Post.updateOne({ _id: existing.repostPostId }, { $set: { isDeleted: true } });
  }
  await Post.updateOne(
    { _id: targetId, repostsCount: { $gt: 0 }, sharesCount: { $gt: 0 } },
    { $inc: { repostsCount: -1, sharesCount: -1 } }
  );
  const updated = await Post.findById(targetId).select("sharesCount repostsCount").lean();
  return {
    undone: true,
    sharesCount: updated?.sharesCount || 0,
    repostsCount: updated?.repostsCount || 0,
  };
};

// ─── 4. Engagement Controls & Insights ───────────────────────────────────────
const updateEngagementSettings = async ({
  userId,
  targetType = "Post",
  targetId,
  hideLikesCount,
  commentsDisabled,
  commentFilterMode,
}) => {
  const { target, ownerId } = await resolveTarget(targetType, targetId, userId);
  if (ownerId !== String(userId)) {
    const err = new Error("Only the content owner can update engagement settings");
    err.statusCode = 403;
    throw err;
  }
  if (hideLikesCount !== undefined) target.hideLikesCount = Boolean(hideLikesCount);
  if (commentsDisabled !== undefined) target.commentsDisabled = Boolean(commentsDisabled);
  if (commentFilterMode !== undefined) target.commentFilterMode = commentFilterMode;
  await target.save();

  emitEngagementEvent(targetType, targetId, "engagement:settings_updated", {
    targetType,
    targetId: String(targetId),
    actorId: String(userId),
    hideLikesCount: target.hideLikesCount,
    commentsDisabled: target.commentsDisabled,
    commentFilterMode: target.commentFilterMode,
  });

  return {
    hideLikesCount: target.hideLikesCount,
    commentsDisabled: target.commentsDisabled,
    commentFilterMode: target.commentFilterMode,
  };
};

const getEngagementInsights = async ({ userId, targetType = "Post", targetId }) => {
  const { target, ownerId } = await resolveTarget(targetType, targetId, userId);
  if (ownerId !== String(userId)) {
    const err = new Error("Only the content owner can view engagement insights");
    err.statusCode = 403;
    throw err;
  }

  const shareBreakdownRows = await Share.aggregate([
    { $match: { targetType, targetId: new mongoose.Types.ObjectId(targetId) } },
    { $group: { _id: "$shareChannel", count: { $sum: 1 } } },
  ]);
  const sharesByChannel = {};
  for (const row of shareBreakdownRows) {
    sharesByChannel[row._id] = row.count;
  }

  const views = Math.max(target.viewsCount || 0, 1);
  const totalEngagements =
    (target.likesCount || 0) + (target.commentsCount || 0) + (target.sharesCount || 0);
  const engagementRate = Number(((totalEngagements / views) * 100).toFixed(2));

  return {
    targetType,
    targetId: String(targetId),
    viewsCount: target.viewsCount || 0,
    likesCount: target.likesCount || 0,
    reactionCounts: target.reactionCounts || {},
    commentsCount: target.commentsCount || 0,
    sharesCount: target.sharesCount || 0,
    repostsCount: target.repostsCount || 0,
    sharesByChannel,
    engagementRate,
  };
};

module.exports = {
  resolveTarget,
  toggleReaction,
  getReactionsList,
  createComment,
  getComments,
  getReplies,
  editComment,
  deleteComment,
  pinComment,
  hideComment,
  createShare,
  undoRepost,
  updateEngagementSettings,
  getEngagementInsights,
};
