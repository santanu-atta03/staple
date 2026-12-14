const crypto = require("crypto");
const mongoose = require("mongoose");

const channelMatrixSchema = new mongoose.Schema(
  {
    inApp: { type: Boolean, default: true },
    push: { type: Boolean, default: true },
    email: { type: Boolean, default: false },
  },
  { _id: false }
);

const notificationPreferenceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    globalPauseUntil: {
      type: Date,
      default: null,
    },
    quietHours: {
      enabled: { type: Boolean, default: false },
      startHour: { type: Number, min: 0, max: 23, default: 22 },
      endHour: { type: Number, min: 0, max: 23, default: 7 },
      timezone: { type: String, default: "UTC" },
      allowCriticalSecurity: { type: Boolean, default: true },
    },
    channels: {
      likesAndReactions: {
        type: channelMatrixSchema,
        default: () => ({ inApp: true, push: true, email: false }),
      },
      commentsAndReplies: {
        type: channelMatrixSchema,
        default: () => ({ inApp: true, push: true, email: false }),
      },
      mentionsAndTags: {
        type: channelMatrixSchema,
        default: () => ({ inApp: true, push: true, email: true }),
      },
      followsAndRequests: {
        type: channelMatrixSchema,
        default: () => ({ inApp: true, push: true, email: true }),
      },
      directMessages: {
        type: channelMatrixSchema,
        default: () => ({ inApp: true, push: true, email: false }),
      },
      liveAndStories: {
        type: channelMatrixSchema,
        default: () => ({ inApp: true, push: true, email: false }),
      },
      monetizationAndEarnings: {
        type: channelMatrixSchema,
        default: () => ({ inApp: true, push: true, email: true }),
      },
      accountAndSecurity: {
        type: channelMatrixSchema,
        default: () => ({ inApp: true, push: true, email: true }),
      },
    },
    emailDigest: {
      frequency: {
        type: String,
        enum: ["off", "daily", "weekly"],
        default: "weekly",
      },
      lastSentAt: { type: Date, default: null },
    },
    unsubscribeToken: {
      type: String,
      unique: true,
      default: () => crypto.randomBytes(32).toString("hex"),
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model(
  "NotificationPreference",
  notificationPreferenceSchema
);
