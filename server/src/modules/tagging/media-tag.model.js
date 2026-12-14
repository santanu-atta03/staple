const mongoose = require("mongoose");

const mediaTagSchema = new mongoose.Schema(
  {
    targetType: {
      type: String,
      enum: ["Post", "Reel", "Story"],
      required: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    mediaIndex: {
      type: Number,
      default: 0,
      min: 0,
    },
    taggedUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    taggedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    position: {
      x: { type: Number, min: 0, max: 100, default: 50 },
      y: { type: Number, min: 0, max: 100, default: 50 },
      timestampSec: { type: Number, min: 0, default: null },
    },
    approvalStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "approved",
    },
    showOnProfile: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

mediaTagSchema.index(
  { targetType: 1, targetId: 1, mediaIndex: 1, taggedUserId: 1 },
  { unique: true }
);
mediaTagSchema.index({
  taggedUserId: 1,
  approvalStatus: 1,
  showOnProfile: 1,
  createdAt: -1,
});
mediaTagSchema.index({ targetType: 1, targetId: 1, approvalStatus: 1 });

module.exports = mongoose.model("MediaTag", mediaTagSchema);
