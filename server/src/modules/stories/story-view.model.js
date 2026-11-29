const mongoose = require("mongoose");

// Record of each user who viewed a story
const storyViewSchema = new mongoose.Schema(
  {
    storyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Story",
      required: true,
      index: true,
    },
    viewerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    // Which slide indices were fully viewed
    slideIndex: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// One view record per viewer per story (deduplicated)
storyViewSchema.index({ storyId: 1, viewerId: 1 }, { unique: true });
storyViewSchema.index({ storyId: 1, createdAt: -1 });

module.exports = mongoose.model("StoryView", storyViewSchema);
