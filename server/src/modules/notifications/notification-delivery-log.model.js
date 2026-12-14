const mongoose = require("mongoose");

const notificationDeliveryLogSchema = new mongoose.Schema(
  {
    notificationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Notification",
      default: null,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    channel: {
      type: String,
      enum: ["push", "email"],
      required: true,
    },
    templateOrEvent: {
      type: String,
      required: true,
    },
    idempotencyKey: {
      type: String,
      unique: true,
      sparse: true,
    },
    status: {
      type: String,
      enum: [
        "queued",
        "sent",
        "delivered",
        "failed",
        "suppressed_quiet_hours",
        "suppressed_preference",
        "bounced",
      ],
      required: true,
    },
    providerMessageId: {
      type: String,
      default: "",
    },
    errorMessage: {
      type: String,
      default: "",
    },
    attemptCount: {
      type: Number,
      default: 1,
      min: 1,
    },
    sentAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

notificationDeliveryLogSchema.index({ userId: 1, channel: 1, createdAt: -1 });
notificationDeliveryLogSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model(
  "NotificationDeliveryLog",
  notificationDeliveryLogSchema
);
