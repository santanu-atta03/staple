const mongoose = require("mongoose");
const Story = require("./story.model");
const StoryView = require("./story-view.model");
const StoryReaction = require("./story-reaction.model");
const StoryStickerResponse = require("./story-sticker-response.model");
const Highlight = require("./highlight.model");
const CloseFriend = require("./close-friend.model");
const Follow = require("../follows/follow.model");
const Block = require("../users/block.model");
const User = require("../users/user.model");
const notifService = require("../notifications/notification.service");

// ─── Helpers ──────────────────────────────────────────────────────────────────
const getActiveFilter = () => ({
  expiresAt: { $gt: new Date() },
  isActive: true,
  isArchived: { $ne: true },
});

const getBlockedIds = async (userId) => {
  const blocks = await Block.find({
    $or: [{ blockerId: userId }, { blockedId: userId }],
  })
    .select("blockerId blockedId")
    .lean();
  return new Set(blocks.map((b) => (b.blockerId.toString() === userId.toString() ? b.blockedId.toString() : b.blockerId.toString())));
};

// ─── Create story (one slide per call, or multi-slide array) ─────────────────
const createStory = async (authorId, { slides = [], audience = "followers", allowReplies = "everyone", hiddenFrom = [] } = {}) => {
  if (!slides || slides.length === 0) {
    const err = new Error("At least one slide is required");
    err.statusCode = 400;
    throw err;
  }

  const story = await Story.create({
    authorId,
    slides,
    audience,
    allowReplies,
    hiddenFrom,
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    isActive: true,
  });

  // Send MENTION notifications for any tagged users
  const mentionedIds = new Set();
  for (const slide of slides) {
    for (const uid of slide.mentions || []) {
      const uidStr = uid.toString();
      if (uidStr !== authorId.toString() && !mentionedIds.has(uidStr)) {
        mentionedIds.add(uidStr);
        await notifService.createNotification({
          recipientId: uid,
          actorId: authorId,
          type: "MENTION",
          entityId: story._id,
        });
      }
    }
  }

  return story;
};

// ─── Delete story (owner-scoped) ──────────────────────────────────────────────
const deleteStory = async (storyId, userId) => {
  if (!mongoose.isValidObjectId(storyId)) {
    const err = new Error("Invalid story id"); err.statusCode = 400; throw err;
  }
  const story = await Story.findOne({ _id: storyId, authorId: userId });
  if (!story) {
    const err = new Error("Story not found"); err.statusCode = 404; throw err;
  }
  story.isActive = false;
  await story.save();
  return { deleted: true };
};

// ─── Build the stories tray for a given viewer ───────────────────────────────
// Returns array of { author, hasUnseen, stories, seenCount } sorted by unseen first
const getStoriesTray = async (viewerId) => {
  const blockedIds = await getBlockedIds(viewerId);

  // Get the IDs of people the viewer follows
  const followDocs = await Follow.find({ followerId: viewerId })
    .select("followingId")
    .lean();
  const followingIds = followDocs.map((d) => d.followingId);

  // Include viewer's own stories
  const authorIds = [new mongoose.Types.ObjectId(viewerId), ...followingIds];

  // Fetch all active stories from these authors
  const stories = await Story.find({
    authorId: { $in: authorIds },
    ...getActiveFilter(),
  })
    .sort({ createdAt: -1 })
    .populate("authorId", "username fullName avatar isPrivate")
    .lean();

  // Fetch which stories this viewer has already seen
  const viewedDocs = await StoryView.find({
    viewerId,
    storyId: { $in: stories.map((s) => s._id) },
  })
    .select("storyId")
    .lean();
  const viewedSet = new Set(viewedDocs.map((v) => v.storyId.toString()));

  // Group by author, enforce privacy + block rules
  const byAuthor = new Map();

  for (const story of stories) {
    const author = story.authorId;
    if (!author) continue;
    const authorIdStr = author._id.toString();

    // Skip blocked
    if (blockedIds.has(authorIdStr)) continue;

    // Story audience check
    if (story.audience === "close_friends") {
      // Check if viewer is on author's close friends list
      const isCF = await CloseFriend.exists({ ownerId: authorIdStr, friendId: viewerId });
      if (!isCF && authorIdStr !== viewerId.toString()) continue;
    }

    // hiddenFrom check
    if ((story.hiddenFrom || []).some((id) => id.toString() === viewerId.toString())) continue;

    if (!byAuthor.has(authorIdStr)) {
      byAuthor.set(authorIdStr, {
        authorId: authorIdStr,
        author: {
          _id: author._id,
          username: author.username,
          fullName: author.fullName,
          avatar: author.avatar || "/default-avatar.svg",
          isPrivate: author.isPrivate,
        },
        isOwnStory: authorIdStr === viewerId.toString(),
        stories: [],
        hasUnseen: false,
        seenCount: 0,
        latestAt: null,
      });
    }

    const entry = byAuthor.get(authorIdStr);
    const seen = viewedSet.has(story._id.toString());
    if (!seen) entry.hasUnseen = true;
    else entry.seenCount++;
    if (!entry.latestAt || story.createdAt > entry.latestAt) entry.latestAt = story.createdAt;
    entry.stories.push({ ...story, isSeen: seen });
  }

  // Sort: viewer's own first, then unseen, then seen; within each group newest first
  const tray = [...byAuthor.values()].sort((a, b) => {
    if (a.isOwnStory) return -1;
    if (b.isOwnStory) return 1;
    if (a.hasUnseen !== b.hasUnseen) return a.hasUnseen ? -1 : 1;
    return new Date(b.latestAt) - new Date(a.latestAt);
  });

  return tray;
};

// ─── Get a single story (with auth check) ────────────────────────────────────
const getStory = async (storyId, viewerId) => {
  if (!mongoose.isValidObjectId(storyId)) {
    const err = new Error("Invalid story id"); err.statusCode = 400; throw err;
  }
  const story = await Story.findOne({ _id: storyId, ...getActiveFilter() })
    .populate("authorId", "username fullName avatar isPrivate")
    .lean();
  if (!story) {
    const err = new Error("Story not found or expired"); err.statusCode = 404; throw err;
  }
  const authorIdStr = story.authorId._id.toString();
  const viewerIdStr = viewerId.toString();

  // Owner can always see
  if (authorIdStr !== viewerIdStr) {
    // Block check
    const blockedIds = await getBlockedIds(viewerIdStr);
    if (blockedIds.has(authorIdStr)) {
      const err = new Error("Story not found"); err.statusCode = 404; throw err;
    }
    // Audience check
    if (story.audience === "close_friends") {
      const isCF = await CloseFriend.exists({ ownerId: authorIdStr, friendId: viewerIdStr });
      if (!isCF) { const err = new Error("Story not found"); err.statusCode = 404; throw err; }
    }
    // Hidden from check
    if ((story.hiddenFrom || []).some((id) => id.toString() === viewerIdStr)) {
      const err = new Error("Story not found"); err.statusCode = 404; throw err;
    }
  }
  return story;
};

// ─── Record a story view ──────────────────────────────────────────────────────
const recordView = async (storyId, viewerId, slideIndex = 0) => {
  if (!mongoose.isValidObjectId(storyId)) return null;

  const story = await Story.findOne({ _id: storyId, ...getActiveFilter() })
    .select("authorId")
    .lean();
  if (!story) return null;

  // Don't count self-views
  if (story.authorId.toString() === viewerId.toString()) return null;

  await StoryView.updateOne(
    { storyId, viewerId },
    { $set: { slideIndex } },
    { upsert: true }
  );

  const viewCount = await StoryView.countDocuments({ storyId });
  return { viewCount };
};

// ─── Get viewer list (owner-only) ─────────────────────────────────────────────
const getViewerList = async (storyId, ownerId, { page = 1, limit = 30 } = {}) => {
  if (!mongoose.isValidObjectId(storyId)) {
    const err = new Error("Invalid story id"); err.statusCode = 400; throw err;
  }
  const story = await Story.findOne({ _id: storyId, authorId: ownerId }).select("_id").lean();
  if (!story) {
    const err = new Error("Story not found"); err.statusCode = 404; throw err;
  }
  const skip = (page - 1) * limit;
  const views = await StoryView.find({ storyId })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .populate("viewerId", "username fullName avatar")
    .lean();

  const total = await StoryView.countDocuments({ storyId });

  return {
    viewers: views.map((v) => ({
      _id: v.viewerId._id,
      username: v.viewerId.username,
      fullName: v.viewerId.fullName,
      avatar: v.viewerId.avatar || "/default-avatar.svg",
      viewedAt: v.createdAt,
    })),
    total,
    hasMore: skip + views.length < total,
  };
};

// ─── React to a story ─────────────────────────────────────────────────────────
const reactToStory = async (storyId, actorId, emoji = "❤️") => {
  if (!mongoose.isValidObjectId(storyId)) {
    const err = new Error("Invalid story id"); err.statusCode = 400; throw err;
  }
  const story = await Story.findOne({ _id: storyId, ...getActiveFilter() })
    .select("authorId allowReplies")
    .lean();
  if (!story) { const err = new Error("Story not found"); err.statusCode = 404; throw err; }

  const reaction = await StoryReaction.findOneAndUpdate(
    { storyId, actorId },
    { $set: { emoji } },
    { upsert: true, new: true }
  );

  // Notify story author (not self-reaction)
  if (story.authorId.toString() !== actorId.toString()) {
    await notifService.createNotification({
      recipientId: story.authorId,
      actorId,
      type: "LIKE",
      entityId: storyId,
      meta: { emoji, context: "story" },
    });
  }

  return reaction;
};

// ─── Remove reaction ──────────────────────────────────────────────────────────
const removeReaction = async (storyId, actorId) => {
  await StoryReaction.deleteOne({ storyId, actorId });
  return { removed: true };
};

// ─── Reply to story (via messaging) ──────────────────────────────────────────
const replyToStory = async (storyId, senderId, text) => {
  const story = await Story.findOne({ _id: storyId, ...getActiveFilter() })
    .select("authorId audience hiddenFrom allowReplies slides")
    .lean();
  if (!story) { const err = new Error("Story not found or expired"); err.statusCode = 404; throw err; }

  const authorIdStr = story.authorId.toString();
  const senderIdStr = senderId.toString();

  if (authorIdStr !== senderIdStr) {
    if ((story.hiddenFrom || []).some((id) => id.toString() === senderIdStr)) {
      const err = new Error("Story not found"); err.statusCode = 404; throw err;
    }
    if (story.audience === "close_friends") {
      const isCF = await CloseFriend.exists({ ownerId: authorIdStr, friendId: senderIdStr });
      if (!isCF) { const err = new Error("Story not found"); err.statusCode = 404; throw err; }
    }
  }

  if (story.allowReplies === "none") {
    const err = new Error("Replies are disabled for this story"); err.statusCode = 403; throw err;
  }
  if (story.allowReplies === "followers") {
    const isFollowing = await Follow.exists({ followerId: senderId, followingId: story.authorId });
    if (!isFollowing && authorIdStr !== senderIdStr) {
      const err = new Error("Only followers can reply to this story"); err.statusCode = 403; throw err;
    }
  }

  // Block check
  const isBlocked = await Block.exists({
    $or: [
      { blockerId: story.authorId, blockedId: senderId },
      { blockerId: senderId, blockedId: story.authorId },
    ],
  });
  if (isBlocked) { const err = new Error("Cannot reply to this story"); err.statusCode = 403; throw err; }

  // Send message via message service
  const messageService = require("../messages/message.service");
  const coverMedia = story.slides?.[0]?.mediaUrl || null;
  const result = await messageService.getOrCreateDirectConversation(story.authorId, senderId);
  const convId = result.id || result._id || result.conversationId;

  const { message } = await messageService.sendMessage(convId, senderId, {
    text: `↩️ Replied to your story: ${text}`,
    type: "text",
    meta: { storyId: storyId.toString(), storyPreview: coverMedia },
  });

  // Notify story author
  if (authorIdStr !== senderIdStr) {
    await notifService.createNotification({
      recipientId: story.authorId,
      actorId: senderId,
      type: "MESSAGE",
      conversationId: convId,
      meta: { storyId: storyId.toString(), preview: text.slice(0, 80) },
    });
  }

  return { message, conversationId: convId };
};

// ─── Highlights ───────────────────────────────────────────────────────────────
const createHighlight = async (ownerId, { title, storyIds = [], coverUrl = "" }) => {
  const count = await Highlight.countDocuments({ ownerId });
  return Highlight.create({ ownerId, title, storyIds, coverUrl, sortOrder: count });
};

const getHighlights = async (ownerId, viewerId) => {
  const isOwner = ownerId.toString() === viewerId?.toString();
  const highlights = await Highlight.find({ ownerId })
    .sort({ sortOrder: 1 })
    .lean();

  // For non-owners, we still show highlights (they are permanent display items)
  // but we won't show viewer lists
  return highlights.map((h) => ({
    _id: h._id,
    title: h.title,
    coverUrl: h.coverUrl,
    storyCount: h.storyIds.length,
    sortOrder: h.sortOrder,
    isOwner,
  }));
};

const getHighlightStories = async (highlightId, viewerId) => {
  if (!mongoose.isValidObjectId(highlightId)) {
    const err = new Error("Invalid highlight id"); err.statusCode = 400; throw err;
  }
  const highlight = await Highlight.findById(highlightId)
    .populate({
      path: "storyIds",
      populate: { path: "authorId", select: "username fullName avatar" },
    })
    .lean();
  if (!highlight) { const err = new Error("Highlight not found"); err.statusCode = 404; throw err; }

  const ownerIdStr = highlight.ownerId.toString();
  const viewerIdStr = viewerId ? viewerId.toString() : "";
  if (viewerIdStr && ownerIdStr !== viewerIdStr) {
    const blockedIds = await getBlockedIds(viewerIdStr);
    if (blockedIds.has(ownerIdStr)) {
      const err = new Error("Highlight not found"); err.statusCode = 404; throw err;
    }
    const owner = await User.findById(ownerIdStr).select("isPrivate").lean();
    if (owner?.isPrivate) {
      const isFollowing = await Follow.exists({ followerId: viewerIdStr, followingId: ownerIdStr });
      if (!isFollowing) {
        const err = new Error("Highlight not found"); err.statusCode = 404; throw err;
      }
    }
  }

  return highlight;
};

const updateHighlight = async (highlightId, ownerId, updates) => {
  if (!mongoose.isValidObjectId(highlightId)) {
    const err = new Error("Invalid highlight id"); err.statusCode = 400; throw err;
  }
  const highlight = await Highlight.findOneAndUpdate(
    { _id: highlightId, ownerId },
    { $set: updates },
    { new: true }
  );
  if (!highlight) { const err = new Error("Highlight not found"); err.statusCode = 404; throw err; }
  return highlight;
};

const addStoryToHighlight = async (highlightId, storyId, ownerId) => {
  const h = await Highlight.findOneAndUpdate(
    { _id: highlightId, ownerId },
    { $addToSet: { storyIds: storyId } },
    { new: true }
  );
  if (!h) { const err = new Error("Highlight not found"); err.statusCode = 404; throw err; }
  return h;
};

const removeStoryFromHighlight = async (highlightId, storyId, ownerId) => {
  const h = await Highlight.findOneAndUpdate(
    { _id: highlightId, ownerId },
    { $pull: { storyIds: storyId } },
    { new: true }
  );
  if (!h) { const err = new Error("Highlight not found"); err.statusCode = 404; throw err; }
  return h;
};

const deleteHighlight = async (highlightId, ownerId) => {
  const h = await Highlight.findOneAndDelete({ _id: highlightId, ownerId });
  if (!h) { const err = new Error("Highlight not found"); err.statusCode = 404; throw err; }
  return { deleted: true };
};

// ─── Close Friends ────────────────────────────────────────────────────────────
const getCloseFriends = async (ownerId) => {
  const docs = await CloseFriend.find({ ownerId })
    .populate("friendId", "username fullName avatar")
    .lean();
  return docs.map((d) => ({
    _id: d.friendId._id,
    username: d.friendId.username,
    fullName: d.friendId.fullName,
    avatar: d.friendId.avatar || "/default-avatar.svg",
    addedAt: d.createdAt,
  }));
};

const toggleCloseFriend = async (ownerId, friendId) => {
  if (ownerId.toString() === friendId.toString()) {
    const err = new Error("Cannot add yourself"); err.statusCode = 400; throw err;
  }
  const existing = await CloseFriend.findOne({ ownerId, friendId });
  if (existing) {
    await CloseFriend.deleteOne({ ownerId, friendId });
    return { isCloseFriend: false };
  }
  await CloseFriend.create({ ownerId, friendId });
  return { isCloseFriend: true };
};

// ─── My active stories ────────────────────────────────────────────────────────
const getMyStories = async (userId) => {
  const stories = await Story.find({ authorId: userId, ...getActiveFilter() })
    .sort({ createdAt: -1 })
    .lean();
  const viewCounts = await Promise.all(
    stories.map((s) => StoryView.countDocuments({ storyId: s._id }))
  );
  return stories.map((s, i) => ({ ...s, viewCount: viewCounts[i] }));
};

// ─── Private Story Archive (owner-only) ───────────────────────────────────────
const getStoryArchive = async (userId, { page = 1, limit = 24 } = {}) => {
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 24));
  const skip = (safePage - 1) * safeLimit;
  const filter = {
    authorId: userId,
    isActive: true,
    $or: [{ expiresAt: { $lte: new Date() } }, { isArchived: true }],
  };
  const [stories, total] = await Promise.all([
    Story.find(filter).sort({ createdAt: -1 }).skip(skip).limit(safeLimit).lean(),
    Story.countDocuments(filter),
  ]);
  return {
    stories,
    total,
    page: safePage,
    hasMore: skip + stories.length < total,
  };
};

const restoreArchivedStory = async (storyId, userId) => {
  if (!mongoose.isValidObjectId(storyId)) {
    const err = new Error("Invalid story id"); err.statusCode = 400; throw err;
  }
  const story = await Story.findOneAndUpdate(
    { _id: storyId, authorId: userId, isActive: true },
    {
      $set: {
        isArchived: false,
        archivedAt: null,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    },
    { new: true }
  ).lean();
  if (!story) {
    const err = new Error("Archived story not found"); err.statusCode = 404; throw err;
  }
  return story;
};

const deleteArchivedStory = async (storyId, userId) => {
  return deleteStory(storyId, userId);
};

// ─── Interactive Stickers ─────────────────────────────────────────────────────
const submitStickerResponse = async (storyId, stickerId, userId, { value }) => {
  const story = await getStory(storyId, userId);
  let targetSticker = null;
  for (const slide of story.slides || []) {
    const found = (slide.interactiveStickers || []).find((s) => s.stickerId === stickerId);
    if (found) {
      targetSticker = found;
      break;
    }
  }
  if (!targetSticker) {
    const err = new Error("Sticker not found on this story"); err.statusCode = 404; throw err;
  }

  if (targetSticker.type === "poll" || targetSticker.type === "quiz") {
    const idx = Number(value);
    if (!Number.isInteger(idx) || idx < 0 || idx >= (targetSticker.options || []).length) {
      const err = new Error("Invalid option index"); err.statusCode = 400; throw err;
    }
    const existing = await StoryStickerResponse.findOne({ storyId, stickerId, userId }).lean();
    if (existing) {
      const err = new Error("You have already voted on this sticker"); err.statusCode = 409; throw err;
    }
  } else if (targetSticker.type === "emoji_slider") {
    const num = Number(value);
    if (Number.isNaN(num) || num < 0 || num > 100) {
      const err = new Error("Slider value must be between 0 and 100"); err.statusCode = 400; throw err;
    }
  } else if (targetSticker.type === "question") {
    if (!String(value || "").trim()) {
      const err = new Error("Response text is required"); err.statusCode = 400; throw err;
    }
  }

  const doc = await StoryStickerResponse.findOneAndUpdate(
    { storyId, stickerId, userId },
    { $set: { type: targetSticker.type, value } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();

  const authorIdStr = (story.authorId?._id || story.authorId).toString();
  if (authorIdStr !== userId.toString()) {
    await notifService.createNotification({
      recipientId: authorIdStr,
      actorId: userId,
      type: "LIKE",
      entityId: storyId,
      meta: { stickerType: targetSticker.type, context: "story_sticker" },
    }).catch(() => {});
  }

  return doc;
};

const getStickerResults = async (storyId, stickerId, viewerId) => {
  const story = await getStory(storyId, viewerId);
  let targetSticker = null;
  for (const slide of story.slides || []) {
    const found = (slide.interactiveStickers || []).find((s) => s.stickerId === stickerId);
    if (found) {
      targetSticker = found;
      break;
    }
  }
  if (!targetSticker) {
    const err = new Error("Sticker not found"); err.statusCode = 404; throw err;
  }

  const responses = await StoryStickerResponse.find({ storyId, stickerId })
    .populate("userId", "username fullName avatar")
    .lean();

  const isOwner = (story.authorId?._id || story.authorId).toString() === viewerId.toString();

  if (targetSticker.type === "poll" || targetSticker.type === "quiz") {
    const counts = (targetSticker.options || []).map(() => 0);
    let myVote = null;
    for (const r of responses) {
      const idx = Number(r.value);
      if (idx >= 0 && idx < counts.length) counts[idx] += 1;
      if (r.userId?._id?.toString() === viewerId.toString()) myVote = idx;
    }
    return {
      type: targetSticker.type,
      totalVotes: responses.length,
      counts,
      myVote,
      correctIndex: targetSticker.type === "quiz" ? targetSticker.correctIndex : null,
    };
  }

  if (targetSticker.type === "emoji_slider") {
    const sum = responses.reduce((acc, r) => acc + (Number(r.value) || 0), 0);
    return {
      type: "emoji_slider",
      totalResponses: responses.length,
      average: responses.length ? Math.round(sum / responses.length) : 0,
    };
  }

  return {
    type: "question",
    totalResponses: responses.length,
    responses: isOwner
      ? responses.map((r) => ({
          id: r._id.toString(),
          value: r.value,
          user: r.userId
            ? { username: r.userId.username, fullName: r.userId.fullName, avatar: r.userId.avatar }
            : null,
          createdAt: r.createdAt,
        }))
      : [],
  };
};

module.exports = {
  createStory,
  deleteStory,
  getStoriesTray,
  getStory,
  recordView,
  getViewerList,
  reactToStory,
  removeReaction,
  replyToStory,
  createHighlight,
  getHighlights,
  getHighlightStories,
  updateHighlight,
  addStoryToHighlight,
  removeStoryFromHighlight,
  deleteHighlight,
  getCloseFriends,
  toggleCloseFriend,
  getMyStories,
  getStoryArchive,
  restoreArchivedStory,
  deleteArchivedStory,
  submitStickerResponse,
  getStickerResults,
};
