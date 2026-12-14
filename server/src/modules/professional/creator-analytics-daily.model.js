const mongoose = require("mongoose");

const creatorAnalyticsDailySchema = new mongoose.Schema(
  {
    creatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    dateKey: {
      type: String,
      required: true, // 'YYYY-MM-DD'
    },
    profileVisits: { type: Number, default: 0, min: 0 },
    uniqueProfileVisitors: { type: Number, default: 0, min: 0 },
    externalLinkClicks: { type: Number, default: 0, min: 0 },
    actionButtonClicks: { type: Number, default: 0, min: 0 },
    accountsReached: { type: Number, default: 0, min: 0 },
    impressions: { type: Number, default: 0, min: 0 },
    newFollowers: { type: Number, default: 0, min: 0 },
    unfollows: { type: Number, default: 0, min: 0 },
    postLikes: { type: Number, default: 0, min: 0 },
    postComments: { type: Number, default: 0, min: 0 },
    postShares: { type: Number, default: 0, min: 0 },
    postSaves: { type: Number, default: 0, min: 0 },
    reelPlays: { type: Number, default: 0, min: 0 },
    storyViews: { type: Number, default: 0, min: 0 },
  },
  {
    timestamps: true,
  }
);

creatorAnalyticsDailySchema.index({ creatorId: 1, dateKey: 1 }, { unique: true });
creatorAnalyticsDailySchema.index({ creatorId: 1, dateKey: -1 });

module.exports = mongoose.model("CreatorAnalyticsDaily", creatorAnalyticsDailySchema);
