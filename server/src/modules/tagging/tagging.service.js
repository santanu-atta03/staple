const mongoose = require("mongoose");
const Hashtag = require("./hashtag.model");
const HashtagUsage = require("./hashtag-usage.model");
const Mention = require("./mention.model");
const MediaTag = require("./media-tag.model");
const User = require("../users/user.model");
const Post = require("../posts/post.model");
const Follow = require("../follows/follow.model");
const Block = require("../users/block.model");
const notificationService = require("../notifications/notification.service");
const { getIO } = require("../../config/socket");

const MAX_HASHTAGS_PER_ITEM = 30;
const MAX_MENTIONS_PER_ITEM = 20;

const escapeRegex = (str = "") =>
  String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizeHashtag = (raw = "") =>
  String(raw)
    .trim()
    .replace(/^#+/, "")
    .replace(/[^\p{L}\p{N}_]/gu, "")
    .toLowerCase()
    .slice(0, 60);

const parseHashtags = (text = "", explicitTags = []) => {
  const cleanedText = String(text || "").replace(/https?:\/\/\S+/gi, " ");
  const seen = new Map(); // normalized -> displayTag

  const regex = /(^|[\s,.;:!?()[\]{}"'])#([\p{L}\p{N}_]{1,60})/gu;
  let match;
  while ((match = regex.exec(cleanedText)) !== null) {
    const rawDisplay = match[2];
    const norm = normalizeHashtag(rawDisplay);
    if (!norm) continue;
    if (!seen.has(norm)) {
      seen.set(norm, rawDisplay);
    }
    if (seen.size >= MAX_HASHTAGS_PER_ITEM) break;
  }

  if (Array.isArray(explicitTags)) {
    for (const raw of explicitTags) {
      if (seen.size >= MAX_HASHTAGS_PER_ITEM) break;
      const stripped = String(raw || "").trim().replace(/^#+/, "");
      const norm = normalizeHashtag(stripped);
      if (norm && !seen.has(norm)) {
        seen.set(norm, stripped);
      }
    }
  }

  return Array.from(seen.entries()).map(([tag, displayTag]) => ({
    tag,
    displayTag,
  }));
};

const parseMentions = (text = "") => {
  const source = String(text || "");
  const regex = /(^|[\s,.;:!?()[\]{}"'])@([a-zA-Z0-9_.]{2,30})/g;
  const results = [];
  const seen = new Set();
  let match;
  while ((match = regex.exec(source)) !== null) {
    const rawUsername = match[2].replace(/\.+$/, "");
    if (rawUsername.length < 2) continue;
    const lower = rawUsername.toLowerCase();
    const startIndex = match.index + match[1].length;
    const endIndex = startIndex + 1 + rawUsername.length;
    if (!seen.has(lower)) {
      seen.add(lower);
      results.push({ username: lower, startIndex, endIndex });
    }
    if (results.length >= MAX_MENTIONS_PER_ITEM) break;
  }
  return results;
};

const computeTrendingScore = ({
  recentUsage24h = 0,
  previousUsage24h = 0,
  totalUsageCount = 0,
  lastUsedAt = new Date(),
}) => {
  const velocity = Math.min((recentUsage24h + 1) / (previousUsage24h + 1), 5);
  const hoursAgo = Math.max(
    0,
    (Date.now() - new Date(lastUsedAt).getTime()) / 3600000
  );
  const recencyDecay = Math.exp(-hoursAgo / 48);
  const score =
    (recentUsage24h * 2.5 + totalUsageCount * 0.25) * velocity * recencyDecay;
  return Number(score.toFixed(4));
};

const getBlockedUserIdSet = async (userId) => {
  if (!userId) return new Set();
  const blocks = await Block.find({
    $or: [{ blockerId: userId }, { blockedId: userId }],
  })
    .select("blockerId blockedId")
    .lean();
  const set = new Set();
  const selfStr = userId.toString();
  for (const b of blocks) {
    const b1 = b.blockerId.toString();
    const b2 = b.blockedId.toString();
    if (b1 !== selfStr) set.add(b1);
    if (b2 !== selfStr) set.add(b2);
  }
  return set;
};

const emitSocketEvent = (room, event, payload) => {
  try {
    const io = getIO();
    if (io) io.to(room).emit(event, payload);
  } catch {
    // Socket may not be initialized in unit/integration tests
  }
};

const resolveMentionUsers = async (parsedMentions, actorId) => {
  if (!parsedMentions.length) return [];
  const usernames = parsedMentions.map((m) => m.username);
  const [users, blockedSet] = await Promise.all([
    User.find({
      username: { $in: usernames },
      isActive: true,
      isSuspended: { $ne: true },
      deletedAt: null,
    })
      .select("_id username privacySettings")
      .lean(),
    getBlockedUserIdSet(actorId),
  ]);

  const byUsername = new Map(users.map((u) => [u.username.toLowerCase(), u]));
  const actorStr = actorId ? actorId.toString() : null;

  const resolved = [];
  for (const m of parsedMentions) {
    const u = byUsername.get(m.username);
    if (!u) continue;
    const uStr = u._id.toString();
    if (actorStr && uStr === actorStr) continue;
    if (blockedSet.has(uStr)) continue;

    const allowMentions = u.privacySettings?.allowMentions || "everyone";
    if (allowMentions === "nobody") continue;
    if (allowMentions === "followers" && actorId) {
      const follows = await Follow.exists({
        followerId: actorId,
        followingId: u._id,
      });
      if (!follows) continue;
    }

    resolved.push({
      userId: u._id,
      username: u.username,
      startIndex: m.startIndex,
      endIndex: m.endIndex,
    });
  }
  return resolved;
};

const adjustHashtagCount = async ({
  tag,
  displayTag = tag,
  targetType,
  delta,
}) => {
  const countField = targetType === "Reel" ? "reelsCount" : "postsCount";
  const now = new Date();
  if (delta > 0) {
    const doc = await Hashtag.findOneAndUpdate(
      { tag },
      {
        $inc: {
          [countField]: 1,
          totalUsageCount: 1,
          recentUsage24h: 1,
        },
        $set: { lastUsedAt: now },
        $setOnInsert: { displayTag: displayTag || tag },
      },
      { upsert: true, returnDocument: "after" }
    );
    doc.trendingScore = computeTrendingScore(doc);
    await doc.save();
    return doc;
  }

  // Decrement safely without going below 0
  const doc = await Hashtag.findOneAndUpdate(
    { tag },
    [
      {
        $set: {
          [countField]: { $max: [0, { $subtract: [`$${countField}`, 1] }] },
          totalUsageCount: { $max: [0, { $subtract: ["$totalUsageCount", 1] }] },
          recentUsage24h: { $max: [0, { $subtract: ["$recentUsage24h", 1] }] },
        },
      },
    ],
    { returnDocument: "after", updatePipeline: true }
  );
  if (doc) {
    doc.trendingScore = computeTrendingScore(doc);
    await doc.save();
  }
  return doc;
};

/**
 * Synchronize hashtags, mentions, and (optionally) media tags for create/edit/delete lifecycles.
 */
const syncContentEntities = async ({
  targetType,
  targetId,
  actorId,
  parentTargetId = null,
  text = "",
  explicitTags = [],
  isDelete = false,
  emitNotifications = true,
}) => {
  const result = {
    hashtags: [],
    legacyTags: [],
    mentions: [],
    mentionMetadata: [],
  };

  // 1. Hashtags (Post / Reel)
  if (targetType === "Post" || targetType === "Reel") {
    const existingUsages = await HashtagUsage.find({ targetType, targetId })
      .select("tag")
      .lean();
    const existingSet = new Set(existingUsages.map((u) => u.tag));

    if (isDelete) {
      if (existingUsages.length > 0) {
        await HashtagUsage.deleteMany({ targetType, targetId });
        for (const u of existingUsages) {
          await adjustHashtagCount({ tag: u.tag, targetType, delta: -1 });
        }
      }
    } else {
      const parsedTags = parseHashtags(text, explicitTags);
      const desiredMap = new Map(parsedTags.map((t) => [t.tag, t.displayTag]));
      const added = parsedTags.filter((t) => !existingSet.has(t.tag));
      const removed = Array.from(existingSet).filter((t) => !desiredMap.has(t));

      if (removed.length > 0) {
        await HashtagUsage.deleteMany({
          targetType,
          targetId,
          tag: { $in: removed },
        });
        for (const tag of removed) {
          await adjustHashtagCount({ tag, targetType, delta: -1 });
        }
      }

      for (const item of added) {
        try {
          await HashtagUsage.create({
            targetType,
            targetId,
            tag: item.tag,
            userId: actorId,
          });
          await adjustHashtagCount({
            tag: item.tag,
            displayTag: item.displayTag,
            targetType,
            delta: 1,
          });
        } catch (err) {
          if (err.code !== 11000) throw err;
        }
      }

      result.hashtags = parsedTags.map((t) => t.tag);
      result.legacyTags = parsedTags.map((t) => `#${t.tag}`);
    }
  }

  // 2. Mentions (Post / Reel / Comment / Story)
  if (isDelete) {
    await Mention.deleteMany({ targetType, targetId });
  } else {
    const parsedMentions = parseMentions(text);
    const resolvedMentions = await resolveMentionUsers(parsedMentions, actorId);
    const desiredIds = new Set(resolvedMentions.map((m) => m.userId.toString()));

    const existingMentions = await Mention.find({ targetType, targetId }).lean();
    const existingMap = new Map(
      existingMentions.map((m) => [m.mentionedUserId.toString(), m])
    );

    const removedIds = existingMentions
      .filter((m) => !desiredIds.has(m.mentionedUserId.toString()))
      .map((m) => m.mentionedUserId);

    if (removedIds.length > 0) {
      await Mention.deleteMany({
        targetType,
        targetId,
        mentionedUserId: { $in: removedIds },
      });
    }

    for (const m of resolvedMentions) {
      const mIdStr = m.userId.toString();
      if (!existingMap.has(mIdStr)) {
        const mentionDoc = await Mention.findOneAndUpdate(
          { targetType, targetId, mentionedUserId: m.userId },
          {
            $setOnInsert: {
              actorUserId: actorId,
              parentTargetId,
              handleUsed: m.username,
              isNotified: false,
            },
          },
          { upsert: true, returnDocument: "after" }
        );

        if (emitNotifications && !mentionDoc.isNotified) {
          const notif = await notificationService.createNotification({
            recipientId: m.userId,
            actorId,
            type: "MENTION",
            entityId: parentTargetId || targetId,
            commentId: targetType === "Comment" ? targetId : null,
            meta: {
              targetType,
              targetId: targetId.toString(),
              preview: String(text || "").slice(0, 80),
            },
          });
          mentionDoc.isNotified = true;
          await mentionDoc.save();
          if (notif) {
            emitSocketEvent(`user:${mIdStr}`, "notification:new", notif);
          }
        }
      }
    }

    result.mentions = resolvedMentions.map((m) => m.userId);
    result.mentionMetadata = resolvedMentions;
  }

  // 3. Cleanup MediaTags on delete
  if (isDelete && (targetType === "Post" || targetType === "Reel" || targetType === "Story")) {
    await MediaTag.deleteMany({ targetType, targetId });
  }

  return result;
};

const syncPostTaggedUsersCache = async (targetType, targetId) => {
  if (targetType !== "Post") return;
  const tags = await MediaTag.find({ targetType, targetId }).lean();
  const approvedIds = Array.from(
    new Set(
      tags
        .filter((t) => t.approvalStatus === "approved")
        .map((t) => t.taggedUserId.toString())
    )
  );
  await Post.findByIdAndUpdate(targetId, {
    $set: {
      taggedUsers: approvedIds,
      hasMediaTags: tags.some((t) => t.approvalStatus !== "rejected"),
    },
  });
};

const canTagTargetUser = async (actorId, targetUser) => {
  if (!targetUser || !targetUser.isActive || targetUser.deletedAt) {
    const err = new Error("User not found");
    err.statusCode = 404;
    throw err;
  }
  const actorStr = actorId.toString();
  const targetStr = targetUser._id.toString();
  if (actorStr === targetStr) return true;

  const blocked = await Block.exists({
    $or: [
      { blockerId: actorId, blockedId: targetUser._id },
      { blockerId: targetUser._id, blockedId: actorId },
    ],
  });
  if (blocked) {
    const err = new Error("You cannot tag this user");
    err.statusCode = 403;
    throw err;
  }

  const effectivePrivacy =
    targetUser.tagPrivacy ||
    (targetUser.privacySettings?.allowTagging === "nobody"
      ? "none"
      : targetUser.privacySettings?.allowTagging) ||
    "everyone";

  if (effectivePrivacy === "none") {
    const err = new Error("This user does not allow tagging");
    err.statusCode = 403;
    throw err;
  }

  if (effectivePrivacy === "followers") {
    const follows = await Follow.exists({
      $or: [
        { followerId: actorId, followingId: targetUser._id },
        { followerId: targetUser._id, followingId: actorId },
      ],
    });
    if (!follows) {
      const err = new Error("Only followers can tag this user");
      err.statusCode = 403;
      throw err;
    }
  }

  return true;
};

const verifyTagTargetOwnership = async ({ targetType, targetId, userId }) => {
  if (targetType === "Post" || targetType === "Reel") {
    const post = await Post.findById(targetId).select("authorId isDeleted").lean();
    if (!post || post.isDeleted) {
      const err = new Error("Target content not found");
      err.statusCode = 404;
      throw err;
    }
    if (post.authorId.toString() !== userId.toString()) {
      const err = new Error("Only the content owner can add media tags");
      err.statusCode = 403;
      throw err;
    }
    return post;
  }
  if (targetType === "Story") {
    const Story = require("../stories/story.model");
    const story = await Story.findById(targetId).select("authorId isActive").lean();
    if (!story || !story.isActive) {
      const err = new Error("Story not found");
      err.statusCode = 404;
      throw err;
    }
    if (story.authorId.toString() !== userId.toString()) {
      const err = new Error("Only the story owner can add tags");
      err.statusCode = 403;
      throw err;
    }
    return story;
  }
  const err = new Error("Unsupported target type");
  err.statusCode = 400;
  throw err;
};

const addOrUpdateMediaTag = async ({
  targetType,
  targetId,
  taggedByUserId,
  taggedUserId,
  mediaIndex = 0,
  position = { x: 50, y: 50, timestampSec: null },
}) => {
  await verifyTagTargetOwnership({ targetType, targetId, userId: taggedByUserId });

  const targetUser = await User.findById(taggedUserId)
    .select("_id username fullName avatar isActive deletedAt tagPrivacy requireTagApproval privacySettings")
    .lean();

  await canTagTargetUser(taggedByUserId, targetUser);

  const isSelfTag = targetUser._id.toString() === taggedByUserId.toString();
  const approvalStatus = isSelfTag
    ? "approved"
    : targetUser.requireTagApproval
    ? "pending"
    : "approved";

  const clampedX = Math.max(0, Math.min(100, Number(position?.x ?? 50)));
  const clampedY = Math.max(0, Math.min(100, Number(position?.y ?? 50)));
  const timestampSec =
    position?.timestampSec !== undefined && position?.timestampSec !== null
      ? Math.max(0, Number(position.timestampSec))
      : null;

  const existing = await MediaTag.findOne({
    targetType,
    targetId,
    mediaIndex,
    taggedUserId: targetUser._id,
  }).lean();

  const tagDoc = await MediaTag.findOneAndUpdate(
    { targetType, targetId, mediaIndex, taggedUserId: targetUser._id },
    {
      $set: {
        taggedByUserId,
        position: { x: clampedX, y: clampedY, timestampSec },
        approvalStatus: existing?.approvalStatus === "approved" && !isSelfTag ? "approved" : approvalStatus,
      },
      $setOnInsert: { showOnProfile: true },
    },
    { upsert: true, returnDocument: "after" }
  ).populate("taggedUserId", "username fullName avatar bio isVerified");

  await syncPostTaggedUsersCache(targetType, targetId);

  if (!existing && !isSelfTag) {
    const notifType =
      tagDoc.approvalStatus === "pending" ? "TAG_REQUEST" : "TAGGED_IN_POST";
    const notif = await notificationService.createNotification({
      recipientId: targetUser._id,
      actorId: taggedByUserId,
      type: notifType,
      entityId: targetId,
      meta: {
        targetType,
        targetId: targetId.toString(),
        tagId: tagDoc._id.toString(),
        mediaIndex,
      },
    });
    if (notif) {
      emitSocketEvent(`user:${targetUser._id}`, "notification:new", notif);
    }
  }

  emitSocketEvent(`engagement:${targetType}:${targetId}`, "tag:updated", {
    targetType,
    targetId: targetId.toString(),
    tag: tagDoc,
  });

  return tagDoc;
};

const getMediaTagsForTarget = async ({ targetType, targetId, viewerId = null }) => {
  const blockedSet = await getBlockedUserIdSet(viewerId);
  const tags = await MediaTag.find({ targetType, targetId })
    .populate("taggedUserId", "username fullName avatar bio")
    .lean();

  const viewerStr = viewerId ? viewerId.toString() : null;
  return tags.filter((t) => {
    const taggedStr = t.taggedUserId?._id?.toString() || t.taggedUserId?.toString();
    const taggerStr = t.taggedByUserId?.toString();
    if (blockedSet.has(taggedStr)) return false;
    if (t.approvalStatus === "approved") return true;
    if (t.approvalStatus === "pending" && viewerStr) {
      return viewerStr === taggedStr || viewerStr === taggerStr;
    }
    return false;
  });
};

const removeMediaTag = async ({ tagId, userId }) => {
  const tag = await MediaTag.findById(tagId);
  if (!tag) {
    const err = new Error("Tag not found");
    err.statusCode = 404;
    throw err;
  }

  let isOwner = false;
  if (tag.targetType === "Post" || tag.targetType === "Reel") {
    const post = await Post.findById(tag.targetId).select("authorId").lean();
    isOwner = post?.authorId?.toString() === userId.toString();
  }
  const isTagged = tag.taggedUserId.toString() === userId.toString();
  const isTagger = tag.taggedByUserId.toString() === userId.toString();

  if (!isOwner && !isTagged && !isTagger) {
    const err = new Error("Not authorized to remove this tag");
    err.statusCode = 403;
    throw err;
  }

  await MediaTag.deleteOne({ _id: tagId });
  await syncPostTaggedUsersCache(tag.targetType, tag.targetId);

  emitSocketEvent(
    `engagement:${tag.targetType}:${tag.targetId}`,
    "tag:updated",
    {
      targetType: tag.targetType,
      targetId: tag.targetId.toString(),
      removedTagId: tagId.toString(),
    }
  );

  return { removed: true, tagId };
};

const getPendingTagsForUser = async (userId) => {
  return MediaTag.find({
    taggedUserId: userId,
    approvalStatus: "pending",
  })
    .sort({ createdAt: -1 })
    .populate("taggedByUserId", "username fullName avatar")
    .populate("targetId")
    .lean();
};

const updateTagApproval = async ({ tagId, userId, status }) => {
  const tag = await MediaTag.findById(tagId);
  if (!tag) {
    const err = new Error("Tag not found");
    err.statusCode = 404;
    throw err;
  }
  if (tag.taggedUserId.toString() !== userId.toString()) {
    const err = new Error("Only the tagged user can approve or reject this tag");
    err.statusCode = 403;
    throw err;
  }

  tag.approvalStatus = status;
  await tag.save();
  await syncPostTaggedUsersCache(tag.targetType, tag.targetId);

  if (status === "approved") {
    const notif = await notificationService.createNotification({
      recipientId: tag.taggedByUserId,
      actorId: userId,
      type: "TAG_APPROVED",
      entityId: tag.targetId,
      meta: {
        targetType: tag.targetType,
        targetId: tag.targetId.toString(),
        tagId: tag._id.toString(),
      },
    });
    if (notif) {
      emitSocketEvent(`user:${tag.taggedByUserId}`, "notification:new", notif);
    }
  }

  emitSocketEvent(`user:${userId}`, "tag:approval_changed", {
    tagId: tag._id.toString(),
    approvalStatus: status,
  });
  emitSocketEvent(
    `engagement:${tag.targetType}:${tag.targetId}`,
    "tag:approval_changed",
    {
      tagId: tag._id.toString(),
      targetType: tag.targetType,
      targetId: tag.targetId.toString(),
      approvalStatus: status,
    }
  );

  return tag;
};

const updateTagProfileVisibility = async ({ tagId, userId, showOnProfile }) => {
  const tag = await MediaTag.findById(tagId);
  if (!tag) {
    const err = new Error("Tag not found");
    err.statusCode = 404;
    throw err;
  }
  if (tag.taggedUserId.toString() !== userId.toString()) {
    const err = new Error("Only the tagged user can update profile visibility");
    err.statusCode = 403;
    throw err;
  }

  tag.showOnProfile = Boolean(showOnProfile);
  await tag.save();
  return tag;
};

const getTaggedMediaForUser = async ({
  targetUserId,
  viewerId = null,
  cursor = null,
  limit = 20,
}) => {
  const targetUser = await User.findById(targetUserId)
    .select("isPrivate isActive deletedAt")
    .lean();
  if (!targetUser || !targetUser.isActive || targetUser.deletedAt) {
    const err = new Error("User not found");
    err.statusCode = 404;
    throw err;
  }

  const isSelf = viewerId && viewerId.toString() === targetUserId.toString();
  if (viewerId && !isSelf) {
    const blocked = await Block.exists({
      $or: [
        { blockerId: viewerId, blockedId: targetUserId },
        { blockerId: targetUserId, blockedId: viewerId },
      ],
    });
    if (blocked) {
      return { items: [], nextCursor: null };
    }
  }

  if (targetUser.isPrivate && !isSelf) {
    const follows = viewerId
      ? await Follow.exists({ followerId: viewerId, followingId: targetUserId })
      : false;
    if (!follows) {
      return { items: [], nextCursor: null };
    }
  }

  const query = {
    taggedUserId: targetUserId,
    approvalStatus: "approved",
    showOnProfile: true,
  };
  if (cursor && mongoose.Types.ObjectId.isValid(cursor)) {
    query._id = { $lt: new mongoose.Types.ObjectId(cursor) };
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const tagDocs = await MediaTag.find(query)
    .sort({ _id: -1 })
    .limit(safeLimit * 2)
    .lean();

  const postService = require("../posts/post.service");
  const seenPostIds = new Set();
  const orderedIds = [];
  let lastTagId = null;

  for (const td of tagDocs) {
    lastTagId = td._id.toString();
    const tid = td.targetId.toString();
    if (!seenPostIds.has(tid)) {
      seenPostIds.add(tid);
      orderedIds.push(tid);
    }
    if (orderedIds.length >= safeLimit) break;
  }

  const posts = await Post.find({
    _id: { $in: orderedIds },
    isDeleted: { $ne: true },
    isDraft: { $ne: true },
    isArchived: { $ne: true },
  })
    .populate("authorId", "username fullName avatar isPrivate")
    .lean();

  const postMap = new Map(posts.map((p) => [p._id.toString(), p]));
  const items = [];
  for (const id of orderedIds) {
    const post = postMap.get(id);
    if (!post) continue;
    if (await postService.canViewPost(post, viewerId)) {
      items.push(post);
    }
  }

  const nextCursor =
    tagDocs.length >= safeLimit * 2 && lastTagId ? lastTagId : null;
  return { items, nextCursor };
};

const autocompleteHashtags = async ({ q = "", limit = 10 }) => {
  const norm = normalizeHashtag(q);
  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 30);
  const filter = { isBanned: { $ne: true }, totalUsageCount: { $gt: 0 } };
  if (norm) {
    filter.tag = { $regex: `^${escapeRegex(norm)}`, $options: "i" };
  }
  return Hashtag.find(filter)
    .sort({ trendingScore: -1, totalUsageCount: -1 })
    .limit(safeLimit)
    .lean();
};

const getTrendingHashtags = async ({ limit = 15, category = "" }) => {
  const safeLimit = Math.min(Math.max(Number(limit) || 15, 1), 50);
  const filter = { isBanned: { $ne: true }, totalUsageCount: { $gt: 0 } };
  if (category && category !== "all") {
    filter.category = String(category).toLowerCase().trim();
  }
  return Hashtag.find(filter)
    .sort({ trendingScore: -1, totalUsageCount: -1 })
    .limit(safeLimit)
    .lean();
};

const getHashtagOverview = async ({ rawTag }) => {
  const tag = normalizeHashtag(rawTag);
  if (!tag) {
    const err = new Error("Invalid hashtag");
    err.statusCode = 400;
    throw err;
  }
  const doc = await Hashtag.findOne({ tag }).lean();
  if (!doc) {
    return {
      tag,
      displayTag: rawTag.replace(/^#+/, ""),
      postsCount: 0,
      reelsCount: 0,
      totalUsageCount: 0,
      trendingScore: 0,
      isRestricted: false,
      isBanned: false,
    };
  }
  return doc;
};

const getHashtagContent = async ({
  rawTag,
  viewerId = null,
  sort = "top",
  cursor = null,
  limit = 20,
  reelsOnly = false,
}) => {
  const tag = normalizeHashtag(rawTag);
  if (!tag) {
    const err = new Error("Invalid hashtag");
    err.statusCode = 400;
    throw err;
  }

  const hashtagDoc = await Hashtag.findOne({ tag }).lean();
  if (hashtagDoc?.isBanned) {
    return { items: [], nextCursor: null, isBanned: true };
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const query = {
    $or: [{ hashtags: tag }, { tags: `#${tag}` }],
    isDeleted: { $ne: true },
    isDraft: { $ne: true },
    isArchived: { $ne: true },
  };
  if (reelsOnly) {
    query["media.type"] = "video";
  }
  if (cursor && mongoose.Types.ObjectId.isValid(cursor)) {
    query._id = { $lt: new mongoose.Types.ObjectId(cursor) };
  }

  const candidates = await Post.find(query)
    .sort({ _id: -1 })
    .limit(safeLimit * 3)
    .populate("authorId", "username fullName avatar isPrivate")
    .lean();

  const postService = require("../posts/post.service");
  const visible = [];
  for (const p of candidates) {
    if (await postService.canViewPost(p, viewerId)) {
      visible.push(p);
    }
  }

  if (sort === "top") {
    visible.sort((a, b) => {
      const scoreA =
        (a.likesCount || 0) +
        (a.commentsCount || 0) * 2 +
        (a.repostsCount || 0) * 2;
      const scoreB =
        (b.likesCount || 0) +
        (b.commentsCount || 0) * 2 +
        (b.repostsCount || 0) * 2;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
  }

  const items = visible.slice(0, safeLimit);
  const nextCursor =
    candidates.length >= safeLimit * 3 && items.length > 0
      ? items[items.length - 1]._id.toString()
      : null;

  return { items, nextCursor };
};

const autocompleteMentions = async ({ q = "", viewerId = null, limit = 10 }) => {
  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 30);
  const cleaned = String(q || "").trim().replace(/^@/, "");
  const blockedSet = await getBlockedUserIdSet(viewerId);
  const excludedIds = Array.from(blockedSet).map(
    (id) => new mongoose.Types.ObjectId(id)
  );

  const filter = {
    isActive: true,
    isSuspended: { $ne: true },
    deletedAt: null,
  };
  if (excludedIds.length > 0) {
    filter._id = { $nin: excludedIds };
  }
  if (cleaned) {
    const rx = new RegExp(escapeRegex(cleaned), "i");
    filter.$or = [{ username: rx }, { fullName: rx }];
  }

  const users = await User.find(filter)
    .select("_id username fullName avatar followersCount emailVerified privacySettings tagPrivacy")
    .sort({ followersCount: -1 })
    .limit(safeLimit * 2)
    .lean();

  let followingSet = new Set();
  if (viewerId) {
    const follows = await Follow.find({ followerId: viewerId })
      .select("followingId")
      .lean();
    followingSet = new Set(follows.map((f) => f.followingId.toString()));
  }

  users.sort((a, b) => {
    const aFollow = followingSet.has(a._id.toString()) ? 1 : 0;
    const bFollow = followingSet.has(b._id.toString()) ? 1 : 0;
    if (bFollow !== aFollow) return bFollow - aFollow;
    return (b.followersCount || 0) - (a.followersCount || 0);
  });

  return users.slice(0, safeLimit).map((u) => ({
    _id: u._id,
    username: u.username,
    fullName: u.fullName,
    avatar: u.avatar,
    isVerified: Boolean(u.emailVerified),
    isFollowing: followingSet.has(u._id.toString()),
  }));
};

const updateUserTagSettings = async ({ userId, tagPrivacy, requireTagApproval }) => {
  const update = {};
  if (tagPrivacy !== undefined) {
    update.tagPrivacy = tagPrivacy;
    update["privacySettings.allowTagging"] =
      tagPrivacy === "none" ? "nobody" : tagPrivacy;
  }
  if (requireTagApproval !== undefined) {
    update.requireTagApproval = Boolean(requireTagApproval);
  }
  return User.findByIdAndUpdate(
    userId,
    { $set: update },
    { returnDocument: "after" }
  )
    .select("tagPrivacy requireTagApproval privacySettings.allowTagging")
    .lean();
};

module.exports = {
  normalizeHashtag,
  parseHashtags,
  parseMentions,
  computeTrendingScore,
  syncContentEntities,
  addOrUpdateMediaTag,
  getMediaTagsForTarget,
  removeMediaTag,
  getPendingTagsForUser,
  updateTagApproval,
  updateTagProfileVisibility,
  getTaggedMediaForUser,
  autocompleteHashtags,
  getTrendingHashtags,
  getHashtagOverview,
  getHashtagContent,
  autocompleteMentions,
  updateUserTagSettings,
};
