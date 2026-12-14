const router = require("express").Router();
const authenticate = require("../../middleware/auth.middleware");
const rateLimit = require("../../middleware/rateLimit.middleware");
const ctrl = require("./engagement.controller");

// Reactions
router.post(
  "/reactions/toggle",
  authenticate,
  rateLimit("eng_react", 60, 60),
  ctrl.toggleReaction
);
router.get(
  "/reactions/:targetType/:targetId",
  authenticate.optionalAuthenticate,
  ctrl.getReactionsList
);

// Comments & Replies
router.post(
  "/comments",
  authenticate,
  rateLimit("eng_comment", 15, 60),
  ctrl.createComment
);
router.get(
  "/comments/:targetType/:targetId",
  authenticate.optionalAuthenticate,
  ctrl.getComments
);
router.get(
  "/comments/:commentId/replies",
  authenticate.optionalAuthenticate,
  ctrl.getReplies
);
router.patch("/comments/:commentId", authenticate, ctrl.editComment);
router.delete("/comments/:commentId", authenticate, ctrl.deleteComment);
router.patch("/comments/:commentId/pin", authenticate, ctrl.pinComment);
router.patch("/comments/:commentId/hide", authenticate, ctrl.hideComment);

// Shares & Reposts
router.post(
  "/shares",
  authenticate,
  rateLimit("eng_share", 20, 60),
  ctrl.createShare
);
router.delete(
  "/shares/repost/:targetType/:targetId",
  authenticate,
  ctrl.undoRepost
);

// Creator Controls & Insights
router.patch("/settings/:targetType/:targetId", authenticate, ctrl.updateSettings);
router.get("/insights/:targetType/:targetId", authenticate, ctrl.getInsights);

module.exports = router;
