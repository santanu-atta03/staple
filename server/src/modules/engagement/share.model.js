const mongoose = require("mongoose");

const SHARE_CHANNELS = [
  "repost_feed",
  "quote_repost",
  "dm",
  "story",
  "external_link",
  "native_share",
];

const shareSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    targetType: {
      type: String,
      enum: ["Post", "Reel"],
      required: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    shareChannel: {
      type: String,
      enum: SHARE_CHANNELS,
      required: true,
    },
    quoteText: {
      type: String,
      maxlength: 500,
      trim: true,
      default: "",
    },
    recipientIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    repostPostId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Post",
      default: null,
    },
  },
  { timestamps: true }
);

shareSchema.index({ targetType: 1, targetId: 1, shareChannel: 1, createdAt: -1 });
shareSchema.index({ userId: 1, targetType: 1, targetId: 1, shareChannel: 1 });

module.exports = mongoose.model("Share", shareSchema);
module.exports.SHARE_CHANNELS = SHARE_CHANNELS;
