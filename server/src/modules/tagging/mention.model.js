const mongoose = require("mongoose");

const mentionSchema = new mongoose.Schema(
  {
    mentionedUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    actorUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    targetType: {
      type: String,
      enum: ["Post", "Reel", "Comment", "Story"],
      required: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    parentTargetId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    handleUsed: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    isNotified: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

mentionSchema.index({ mentionedUserId: 1, createdAt: -1 });
mentionSchema.index({ targetType: 1, targetId: 1 });
mentionSchema.index(
  { targetType: 1, targetId: 1, mentionedUserId: 1 },
  { unique: true }
);

module.exports = mongoose.model("Mention", mentionSchema);
