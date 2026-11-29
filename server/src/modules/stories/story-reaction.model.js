const mongoose = require("mongoose");

const storyReactionSchema = new mongoose.Schema(
  {
    storyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Story",
      required: true,
      index: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    // emoji reaction (e.g. "❤️", "😂", "🔥")
    emoji: { type: String, maxlength: 10, default: "❤️" },
  },
  { timestamps: true }
);

// One reaction per actor per story (upsert-able)
storyReactionSchema.index({ storyId: 1, actorId: 1 }, { unique: true });

module.exports = mongoose.model("StoryReaction", storyReactionSchema);
