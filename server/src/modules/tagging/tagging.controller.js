const { z } = require("zod");
const taggingService = require("./tagging.service");

const addTagSchema = z.object({
  taggedUserId: z.string().min(1),
  mediaIndex: z.number().int().min(0).max(20).optional().default(0),
  position: z
    .object({
      x: z.number().min(0).max(100).default(50),
      y: z.number().min(0).max(100).default(50),
      timestampSec: z.number().min(0).nullable().optional(),
    })
    .optional(),
});

const approvalSchema = z.object({
  status: z.enum(["approved", "rejected"]),
});

const profileVisSchema = z.object({
  showOnProfile: z.boolean(),
});

const tagSettingsSchema = z.object({
  tagPrivacy: z.enum(["everyone", "followers", "none"]).optional(),
  requireTagApproval: z.boolean().optional(),
});

const getActorId = (req) => req.user?._id || req.user?.id || req.user?.userId || null;

const validateBody = (schema, body) => {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const err = new Error(parsed.error.issues?.[0]?.message || "Invalid input");
    err.statusCode = 400;
    throw err;
  }
  return parsed.data;
};

exports.autocompleteHashtags = async (req, res, next) => {
  try {
    const { q = "", limit = 10 } = req.query;
    const hashtags = await taggingService.autocompleteHashtags({ q, limit });
    res.json({ success: true, hashtags });
  } catch (err) {
    next(err);
  }
};

exports.getTrendingHashtags = async (req, res, next) => {
  try {
    const { limit = 15, category = "" } = req.query;
    const hashtags = await taggingService.getTrendingHashtags({ limit, category });
    res.json({ success: true, hashtags });
  } catch (err) {
    next(err);
  }
};

exports.getHashtagOverview = async (req, res, next) => {
  try {
    const overview = await taggingService.getHashtagOverview({
      rawTag: req.params.tag,
    });
    res.json({ success: true, hashtag: overview });
  } catch (err) {
    next(err);
  }
};

exports.getHashtagPosts = async (req, res, next) => {
  try {
    const { sort = "top", cursor = null, limit = 20 } = req.query;
    const result = await taggingService.getHashtagContent({
      rawTag: req.params.tag,
      viewerId: getActorId(req),
      sort,
      cursor,
      limit,
      reelsOnly: false,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.getHashtagReels = async (req, res, next) => {
  try {
    const { sort = "top", cursor = null, limit = 20 } = req.query;
    const result = await taggingService.getHashtagContent({
      rawTag: req.params.tag,
      viewerId: getActorId(req),
      sort,
      cursor,
      limit,
      reelsOnly: true,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.autocompleteMentions = async (req, res, next) => {
  try {
    const { q = "", limit = 10 } = req.query;
    const users = await taggingService.autocompleteMentions({
      q,
      viewerId: getActorId(req),
      limit,
    });
    res.json({ success: true, users });
  } catch (err) {
    next(err);
  }
};

exports.getMediaTags = async (req, res, next) => {
  try {
    const { targetType, targetId } = req.params;
    const tags = await taggingService.getMediaTagsForTarget({
      targetType,
      targetId,
      viewerId: getActorId(req),
    });
    res.json({ success: true, tags });
  } catch (err) {
    next(err);
  }
};

exports.addOrUpdateMediaTag = async (req, res, next) => {
  try {
    const { targetType, targetId } = req.params;
    const data = validateBody(addTagSchema, req.body);
    const tag = await taggingService.addOrUpdateMediaTag({
      targetType,
      targetId,
      taggedByUserId: getActorId(req),
      taggedUserId: data.taggedUserId,
      mediaIndex: data.mediaIndex,
      position: data.position,
    });
    res.status(201).json({ success: true, tag });
  } catch (err) {
    next(err);
  }
};

exports.removeMediaTag = async (req, res, next) => {
  try {
    const result = await taggingService.removeMediaTag({
      tagId: req.params.tagId,
      userId: getActorId(req),
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.getPendingTags = async (req, res, next) => {
  try {
    const tags = await taggingService.getPendingTagsForUser(getActorId(req));
    res.json({ success: true, tags });
  } catch (err) {
    next(err);
  }
};

exports.updateTagApproval = async (req, res, next) => {
  try {
    const data = validateBody(approvalSchema, req.body);
    const tag = await taggingService.updateTagApproval({
      tagId: req.params.tagId,
      userId: getActorId(req),
      status: data.status,
    });
    res.json({ success: true, tag });
  } catch (err) {
    next(err);
  }
};

exports.updateTagProfileVisibility = async (req, res, next) => {
  try {
    const data = validateBody(profileVisSchema, req.body);
    const tag = await taggingService.updateTagProfileVisibility({
      tagId: req.params.tagId,
      userId: getActorId(req),
      showOnProfile: data.showOnProfile,
    });
    res.json({ success: true, tag });
  } catch (err) {
    next(err);
  }
};

exports.getUserTaggedMedia = async (req, res, next) => {
  try {
    const { cursor = null, limit = 20 } = req.query;
    const result = await taggingService.getTaggedMediaForUser({
      targetUserId: req.params.userId,
      viewerId: getActorId(req),
      cursor,
      limit,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.updateMyTagSettings = async (req, res, next) => {
  try {
    const data = validateBody(tagSettingsSchema, req.body);
    const settings = await taggingService.updateUserTagSettings({
      userId: getActorId(req),
      tagPrivacy: data.tagPrivacy,
      requireTagApproval: data.requireTagApproval,
    });
    res.json({ success: true, settings });
  } catch (err) {
    next(err);
  }
};
