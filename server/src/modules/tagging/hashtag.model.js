const mongoose = require("mongoose");

const hashtagSchema = new mongoose.Schema(
  {
    tag: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 80,
    },
    displayTag: {
      type: String,
      trim: true,
      maxlength: 80,
      default: "",
    },
    postsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    reelsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalUsageCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    recentUsage24h: {
      type: Number,
      default: 0,
      min: 0,
    },
    previousUsage24h: {
      type: Number,
      default: 0,
      min: 0,
    },
    trendingScore: {
      type: Number,
      default: 0,
    },
    category: {
      type: String,
      trim: true,
      lowercase: true,
      default: "general",
    },
    isBanned: {
      type: Boolean,
      default: false,
    },
    isRestricted: {
      type: Boolean,
      default: false,
    },
    lastUsedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

hashtagSchema.index({ trendingScore: -1, totalUsageCount: -1 });
hashtagSchema.index({ tag: "text", displayTag: "text" });
hashtagSchema.index({ lastUsedAt: -1 });

module.exports = mongoose.model("Hashtag", hashtagSchema);
