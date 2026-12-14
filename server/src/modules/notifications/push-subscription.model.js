const mongoose = require("mongoose");

const pushSubscriptionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    deviceId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    platform: {
      type: String,
      enum: ["web", "android", "ios", "desktop"],
      default: "web",
    },
    browser: {
      type: String,
      trim: true,
      maxlength: 80,
      default: "",
    },
    endpoint: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    keys: {
      p256dh: { type: String, default: "" },
      auth: { type: String, default: "" },
    },
    fcmToken: {
      type: String,
      default: "",
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    failureCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastDeliveredAt: {
      type: Date,
      default: null,
    },
    userAgent: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

pushSubscriptionSchema.index({ userId: 1, isActive: 1 });

module.exports = mongoose.model("PushSubscription", pushSubscriptionSchema);
