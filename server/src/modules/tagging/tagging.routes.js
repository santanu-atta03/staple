const express = require("express");
const router = express.Router();
const controller = require("./tagging.controller");
const {
  authenticate,
  optionalAuthenticate,
} = require("../../middleware/auth.middleware");
const rateLimit = require("../../middleware/rateLimit.middleware");

// Hashtags
router.get(
  "/hashtags/autocomplete",
  optionalAuthenticate,
  rateLimit("hashtag-ac", 60, 60),
  controller.autocompleteHashtags
);
router.get(
  "/hashtags/trending",
  optionalAuthenticate,
  controller.getTrendingHashtags
);
router.get(
  "/hashtags/:tag/overview",
  optionalAuthenticate,
  controller.getHashtagOverview
);
router.get(
  "/hashtags/:tag/posts",
  optionalAuthenticate,
  controller.getHashtagPosts
);
router.get(
  "/hashtags/:tag/reels",
  optionalAuthenticate,
  controller.getHashtagReels
);

// Mentions
router.get(
  "/mentions/autocomplete",
  authenticate,
  rateLimit("mention-ac", 60, 60),
  controller.autocompleteMentions
);

// Media Tags
router.get("/tags/me/pending", authenticate, controller.getPendingTags);
router.get(
  "/tags/target/:targetType/:targetId",
  optionalAuthenticate,
  controller.getMediaTags
);
router.post(
  "/tags/target/:targetType/:targetId",
  authenticate,
  rateLimit("tag-create", 30, 60),
  controller.addOrUpdateMediaTag
);
router.delete("/tags/:tagId", authenticate, controller.removeMediaTag);
router.patch("/tags/:tagId/approval", authenticate, controller.updateTagApproval);
router.patch(
  "/tags/:tagId/profile-visibility",
  authenticate,
  controller.updateTagProfileVisibility
);

// User-level Tagged Media & Tag Settings
router.get(
  "/users/:userId/tagged-media",
  optionalAuthenticate,
  controller.getUserTaggedMedia
);
router.patch(
  "/users/me/tag-settings",
  authenticate,
  controller.updateMyTagSettings
);

module.exports = router;
