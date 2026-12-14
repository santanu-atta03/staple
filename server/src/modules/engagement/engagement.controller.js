const { z } = require("zod");
const service = require("./engagement.service");
const { REACTION_TYPES, TARGET_TYPES } = require("./reaction.model");
const { SHARE_CHANNELS } = require("./share.model");

const uid = (req) => req.user?._id || req.user?.id;

const toggleReactionSchema = z.object({
  targetType: z.enum(TARGET_TYPES),
  targetId: z.string().min(1),
  reactionType: z.enum(REACTION_TYPES).default("like"),
});

const createCommentSchema = z.object({
  targetType: z.enum(["Post", "Reel"]).default("Post"),
  targetId: z.string().min(1),
  content: z.string().max(2200).optional().default(""),
  parentCommentId: z.string().nullable().optional().default(null),
  replyToUserId: z.string().nullable().optional().default(null),
  media: z
    .object({
      url: z.string().max(1000),
      publicId: z.string().optional().default(""),
      type: z.string().optional().default("image"),
      width: z.number().optional().default(0),
      height: z.number().optional().default(0),
    })
    .nullable()
    .optional()
    .default(null),
});

const createShareSchema = z.object({
  targetType: z.enum(["Post", "Reel"]).default("Post"),
  targetId: z.string().min(1),
  shareChannel: z.enum(SHARE_CHANNELS),
  quoteText: z.string().max(500).optional().default(""),
  recipientIds: z.array(z.string()).max(10).optional().default([]),
});

const settingsSchema = z.object({
  hideLikesCount: z.boolean().optional(),
  commentsDisabled: z.boolean().optional(),
  commentFilterMode: z.enum(["everyone", "followers", "following", "none"]).optional(),
});

const toggleReaction = async (req, res, next) => {
  try {
    const parsed = toggleReactionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: "Invalid reaction payload" });
    }
    const result = await service.toggleReaction({ userId: uid(req), ...parsed.data });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
};

const getReactionsList = async (req, res, next) => {
  try {
    const { targetType, targetId } = req.params;
    const result = await service.getReactionsList({
      targetType,
      targetId,
      viewerId: uid(req),
      reactionType: req.query.reactionType || "",
      cursor: req.query.cursor || null,
      limit: req.query.limit || 20,
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
};

const createComment = async (req, res, next) => {
  try {
    const parsed = createCommentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: "Invalid comment payload" });
    }
    const comment = await service.createComment({ userId: uid(req), ...parsed.data });
    return res.status(201).json({ success: true, comment });
  } catch (err) {
    return next(err);
  }
};

const getComments = async (req, res, next) => {
  try {
    const { targetType, targetId } = req.params;
    const result = await service.getComments({
      targetType,
      targetId,
      viewerId: uid(req),
      sort: req.query.sort || "top",
      cursor: req.query.cursor || null,
      limit: req.query.limit || 20,
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
};

const getReplies = async (req, res, next) => {
  try {
    const result = await service.getReplies({
      commentId: req.params.commentId,
      viewerId: uid(req),
      cursor: req.query.cursor || null,
      limit: req.query.limit || 20,
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
};

const editComment = async (req, res, next) => {
  try {
    const comment = await service.editComment({
      commentId: req.params.commentId,
      userId: uid(req),
      content: req.body?.content,
    });
    return res.json({ success: true, comment });
  } catch (err) {
    return next(err);
  }
};

const deleteComment = async (req, res, next) => {
  try {
    const result = await service.deleteComment({
      commentId: req.params.commentId,
      userId: uid(req),
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
};

const pinComment = async (req, res, next) => {
  try {
    const result = await service.pinComment({
      commentId: req.params.commentId,
      userId: uid(req),
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
};

const hideComment = async (req, res, next) => {
  try {
    const result = await service.hideComment({
      commentId: req.params.commentId,
      userId: uid(req),
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
};

const createShare = async (req, res, next) => {
  try {
    const parsed = createShareSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: "Invalid share payload" });
    }
    const result = await service.createShare({ userId: uid(req), ...parsed.data });
    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
};

const undoRepost = async (req, res, next) => {
  try {
    const result = await service.undoRepost({
      userId: uid(req),
      targetType: req.params.targetType,
      targetId: req.params.targetId,
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
};

const updateSettings = async (req, res, next) => {
  try {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: "Invalid settings payload" });
    }
    const result = await service.updateEngagementSettings({
      userId: uid(req),
      targetType: req.params.targetType,
      targetId: req.params.targetId,
      ...parsed.data,
    });
    return res.json({ success: true, settings: result });
  } catch (err) {
    return next(err);
  }
};

const getInsights = async (req, res, next) => {
  try {
    const insights = await service.getEngagementInsights({
      userId: uid(req),
      targetType: req.params.targetType,
      targetId: req.params.targetId,
    });
    return res.json({ success: true, insights });
  } catch (err) {
    return next(err);
  }
};

module.exports = {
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
  updateSettings,
  getInsights,
};
