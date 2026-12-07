const router = require("express").Router();
const c = require("./story.controller");
const auth = require("../../middleware/auth.middleware");

// All story routes require authentication
router.use(auth);

// ─── Tray & own stories & archive ─────────────────────────────────────────────
router.get("/tray", c.getStoriesTray);
router.get("/mine", c.getMyStories);
router.get("/archive", c.getStoryArchive);
router.post("/archive/:storyId/restore", c.restoreArchivedStory);
router.delete("/archive/:storyId", c.deleteArchivedStory);

// ─── Highlights (must come before /:storyId) ──────────────────────────────────
router.get("/highlights", c.getHighlights);
router.post("/highlights", c.createHighlight);
router.get("/highlights/:highlightId", c.getHighlightStories);
router.patch("/highlights/:highlightId", c.updateHighlight);
router.post("/highlights/:highlightId/stories", c.addToHighlight);
router.delete("/highlights/:highlightId/stories/:storyId", c.removeFromHighlight);
router.delete("/highlights/:highlightId", c.deleteHighlight);

// Highlights by user
router.get("/user/:userId/highlights", c.getHighlights);

// ─── Close Friends ────────────────────────────────────────────────────────────
router.get("/close-friends", c.getCloseFriends);
router.post("/close-friends/:userId", c.toggleCloseFriend);

// ─── Story CRUD + interactions ────────────────────────────────────────────────
router.post("/", c.createStory);
router.get("/:storyId", c.getStory);
router.delete("/:storyId", c.deleteStory);

// ─── View tracking ────────────────────────────────────────────────────────────
router.post("/:storyId/view", c.viewStory);
router.get("/:storyId/viewers", c.getViewers);

// ─── Reactions ────────────────────────────────────────────────────────────────
router.post("/:storyId/react", c.reactStory);
router.delete("/:storyId/react", c.unreactStory);

// ─── Replies (via messaging) ──────────────────────────────────────────────────
router.post("/:storyId/reply", c.replyStory);

// ─── Interactive Stickers ─────────────────────────────────────────────────────
router.post("/:storyId/stickers/:stickerId/responses", c.submitStickerResponse);
router.get("/:storyId/stickers/:stickerId/results", c.getStickerResults);

module.exports = router;
