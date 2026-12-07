const storyService = require("./story.service");
const mongoose = require("mongoose");

// ─── Helpers ──────────────────────────────────────────────────────────────────
const uid = (req) => req.user?._id || req.user?.id;

// ─── Stories Tray ─────────────────────────────────────────────────────────────
const getStoriesTray = async (req, res, next) => {
  try {
    const tray = await storyService.getStoriesTray(uid(req));
    res.json({ success: true, tray });
  } catch (err) { next(err); }
};

// ─── My active stories ────────────────────────────────────────────────────────
const getMyStories = async (req, res, next) => {
  try {
    const stories = await storyService.getMyStories(uid(req));
    res.json({ success: true, stories });
  } catch (err) { next(err); }
};

// ─── Create story ─────────────────────────────────────────────────────────────
// Body: { slides: [{mediaUrl, mediaType, caption, sticker, bgColor, textColor, duration, mentions}], audience, allowReplies, hiddenFrom }
const createStory = async (req, res, next) => {
  try {
    const { slides, audience, allowReplies, hiddenFrom } = req.body;

    if (!Array.isArray(slides) || slides.length === 0) {
      return res.status(400).json({ success: false, message: "At least one slide is required" });
    }

    // Validate each slide
    for (const slide of slides) {
      if (!slide.mediaUrl && !slide.textContent) {
        return res.status(400).json({ success: false, message: "Each slide must have mediaUrl or textContent" });
      }
      if (slide.mediaType === "video" && slide.duration && slide.duration > 60) {
        return res.status(400).json({ success: false, message: "Video stories cannot exceed 60 seconds" });
      }
    }

    const story = await storyService.createStory(uid(req), {
      slides,
      audience: audience || "followers",
      allowReplies: allowReplies || "everyone",
      hiddenFrom: hiddenFrom || [],
    });

    // Emit privacy-scoped socket event (to owner + authorized followers, never global broadcast for private/CF)
    try {
      const { getIO } = require("../../config/socket");
      const Follow = require("../follows/follow.model");
      const CloseFriend = require("./close-friend.model");
      const io = getIO();
      if (io) {
        const authorIdStr = uid(req).toString();
        io.to(`user:${authorIdStr}`).emit("story:new", { authorId: authorIdStr });
        if ((audience || "followers") === "close_friends") {
          const cfs = await CloseFriend.find({ ownerId: authorIdStr }).select("friendId").lean();
          cfs.forEach((cf) => io.to(`user:${cf.friendId.toString()}`).emit("story:new", { authorId: authorIdStr }));
        } else {
          const hiddenSet = new Set((hiddenFrom || []).map((id) => id.toString()));
          const followers = await Follow.find({ followingId: authorIdStr }).select("followerId").lean();
          followers.forEach((f) => {
            const fid = f.followerId.toString();
            if (!hiddenSet.has(fid)) io.to(`user:${fid}`).emit("story:new", { authorId: authorIdStr });
          });
        }
      }
    } catch {}

    res.status(201).json({ success: true, story });
  } catch (err) { next(err); }
};

// ─── Get single story ─────────────────────────────────────────────────────────
const getStory = async (req, res, next) => {
  try {
    const story = await storyService.getStory(req.params.storyId, uid(req));
    res.json({ success: true, story });
  } catch (err) { next(err); }
};

// ─── Delete story ─────────────────────────────────────────────────────────────
const deleteStory = async (req, res, next) => {
  try {
    await storyService.deleteStory(req.params.storyId, uid(req));
    res.json({ success: true, message: "Story deleted" });
  } catch (err) { next(err); }
};

// ─── Record view ──────────────────────────────────────────────────────────────
const viewStory = async (req, res, next) => {
  try {
    const result = await storyService.recordView(
      req.params.storyId,
      uid(req),
      parseInt(req.body.slideIndex) || 0
    );
    res.json({ success: true, ...(result || {}) });
  } catch (err) { next(err); }
};

// ─── Viewer list (owner only) ─────────────────────────────────────────────────
const getViewers = async (req, res, next) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 30, 100);
    const result = await storyService.getViewerList(req.params.storyId, uid(req), { page, limit });
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

// ─── React to story ───────────────────────────────────────────────────────────
const reactStory = async (req, res, next) => {
  try {
    const { emoji = "❤️" } = req.body;
    const reaction = await storyService.reactToStory(req.params.storyId, uid(req), emoji);
    res.json({ success: true, reaction });
  } catch (err) { next(err); }
};

// ─── Remove reaction ──────────────────────────────────────────────────────────
const unreactStory = async (req, res, next) => {
  try {
    await storyService.removeReaction(req.params.storyId, uid(req));
    res.json({ success: true });
  } catch (err) { next(err); }
};

// ─── Reply to story ───────────────────────────────────────────────────────────
const replyStory = async (req, res, next) => {
  try {
    const { text } = req.body;
    if (!text || !text.trim()) {
      return res.status(400).json({ success: false, message: "Reply text is required" });
    }
    const result = await storyService.replyToStory(req.params.storyId, uid(req), text.trim());
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

// ─── Highlights ───────────────────────────────────────────────────────────────
const getHighlights = async (req, res, next) => {
  try {
    const ownerId = req.params.userId || uid(req);
    const highlights = await storyService.getHighlights(ownerId, uid(req));
    res.json({ success: true, highlights });
  } catch (err) { next(err); }
};

const createHighlight = async (req, res, next) => {
  try {
    const { title, storyIds, coverUrl } = req.body;
    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, message: "Title is required" });
    }
    const h = await storyService.createHighlight(uid(req), { title: title.trim(), storyIds, coverUrl });
    res.status(201).json({ success: true, highlight: h });
  } catch (err) { next(err); }
};

const getHighlightStories = async (req, res, next) => {
  try {
    const h = await storyService.getHighlightStories(req.params.highlightId, uid(req));
    res.json({ success: true, highlight: h });
  } catch (err) { next(err); }
};

const updateHighlight = async (req, res, next) => {
  try {
    const { title, coverUrl, sortOrder } = req.body;
    const updates = {};
    if (title !== undefined) updates.title = title;
    if (coverUrl !== undefined) updates.coverUrl = coverUrl;
    if (sortOrder !== undefined) updates.sortOrder = sortOrder;
    const h = await storyService.updateHighlight(req.params.highlightId, uid(req), updates);
    res.json({ success: true, highlight: h });
  } catch (err) { next(err); }
};

const addToHighlight = async (req, res, next) => {
  try {
    const { storyId } = req.body;
    const h = await storyService.addStoryToHighlight(req.params.highlightId, storyId, uid(req));
    res.json({ success: true, highlight: h });
  } catch (err) { next(err); }
};

const removeFromHighlight = async (req, res, next) => {
  try {
    const h = await storyService.removeStoryFromHighlight(
      req.params.highlightId,
      req.params.storyId,
      uid(req)
    );
    res.json({ success: true, highlight: h });
  } catch (err) { next(err); }
};

const deleteHighlight = async (req, res, next) => {
  try {
    await storyService.deleteHighlight(req.params.highlightId, uid(req));
    res.json({ success: true, message: "Highlight deleted" });
  } catch (err) { next(err); }
};

// ─── Close Friends ────────────────────────────────────────────────────────────
const getCloseFriends = async (req, res, next) => {
  try {
    const list = await storyService.getCloseFriends(uid(req));
    res.json({ success: true, closeFriends: list });
  } catch (err) { next(err); }
};

const toggleCloseFriend = async (req, res, next) => {
  try {
    const result = await storyService.toggleCloseFriend(uid(req), req.params.userId);
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

const getStoryArchive = async (req, res, next) => {
  try {
    const result = await storyService.getStoryArchive(uid(req), {
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

const restoreArchivedStory = async (req, res, next) => {
  try {
    const story = await storyService.restoreArchivedStory(req.params.storyId, uid(req));
    res.json({ success: true, story });
  } catch (err) { next(err); }
};

const deleteArchivedStory = async (req, res, next) => {
  try {
    await storyService.deleteArchivedStory(req.params.storyId, uid(req));
    res.json({ success: true, deleted: true });
  } catch (err) { next(err); }
};

const submitStickerResponse = async (req, res, next) => {
  try {
    const response = await storyService.submitStickerResponse(
      req.params.storyId,
      req.params.stickerId,
      uid(req),
      { value: req.body?.value }
    );
    res.status(201).json({ success: true, response });
  } catch (err) { next(err); }
};

const getStickerResults = async (req, res, next) => {
  try {
    const results = await storyService.getStickerResults(
      req.params.storyId,
      req.params.stickerId,
      uid(req)
    );
    res.json({ success: true, ...results });
  } catch (err) { next(err); }
};

module.exports = {
  getStoriesTray,
  getMyStories,
  createStory,
  getStory,
  deleteStory,
  viewStory,
  getViewers,
  reactStory,
  unreactStory,
  replyStory,
  getHighlights,
  createHighlight,
  getHighlightStories,
  updateHighlight,
  addToHighlight,
  removeFromHighlight,
  deleteHighlight,
  getCloseFriends,
  toggleCloseFriend,
  getStoryArchive,
  restoreArchivedStory,
  deleteArchivedStory,
  submitStickerResponse,
  getStickerResults,
};
