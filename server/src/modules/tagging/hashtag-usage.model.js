const mongoose = require("mongoose");

const hashtagUsageSchema = new mongoose.Schema(
  {
    targetType: {
      type: String,
      enum: ["Post", "Reel"],
      required: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    tag: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

hashtagUsageSchema.index({ targetType: 1, targetId: 1, tag: 1 }, { unique: true });
hashtagUsageSchema.index({ tag: 1, createdAt: -1 });

module.exports = mongoose.model("HashtagUsage", hashtagUsageSchema);
