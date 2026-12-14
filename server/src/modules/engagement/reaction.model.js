const mongoose = require("mongoose");

const REACTION_TYPES = ["like", "love", "haha", "wow", "sad", "fire", "clap"];
const TARGET_TYPES = ["Post", "Reel", "Comment", "Story"];

const reactionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    targetType: {
      type: String,
      enum: TARGET_TYPES,
      required: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      refPath: "targetType",
    },
    reactionType: {
      type: String,
      enum: REACTION_TYPES,
      default: "like",
    },
  },
  { timestamps: true }
);

reactionSchema.index({ userId: 1, targetType: 1, targetId: 1 }, { unique: true });
reactionSchema.index({ targetType: 1, targetId: 1, reactionType: 1, createdAt: -1 });

module.exports = mongoose.model("Reaction", reactionSchema);
module.exports.REACTION_TYPES = REACTION_TYPES;
module.exports.TARGET_TYPES = TARGET_TYPES;
