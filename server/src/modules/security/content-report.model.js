const mongoose = require("mongoose");

const contentReportSchema = new mongoose.Schema(
  {
    reporterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    targetType: {
      type: String,
      enum: ["Post", "Reel", "Story", "Comment", "Message", "LiveStream", "User"],
      required: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    targetOwnerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    reason: {
      type: String,
      enum: [
        "spam",
        "harassment_or_hate",
        "nudity_or_sexual",
        "violence_or_dangerous",
        "scam_or_phishing",
        "impersonation",
        "intellectual_property",
        "misinformation",
        "other",
      ],
      required: true,
    },
    details: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },
    evidenceSnapshot: {
      textPreview: { type: String, default: "" },
      mediaUrls: { type: [String], default: [] },
      capturedAt: { type: Date, default: Date.now },
    },
    status: {
      type: String,
      enum: ["pending", "under_review", "action_taken", "dismissed"],
      default: "pending",
      index: true,
    },
    priority: {
      type: String,
      enum: ["low", "medium", "high", "critical"],
      default: "medium",
    },
    assignedAdminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    resolution: {
      action: {
        type: String,
        enum: [
          "none",
          "content_removed",
          "warning_issued",
          "temp_restriction_24h",
          "temp_restriction_7d",
          "account_suspended",
          "account_banned",
        ],
        default: "none",
      },
      notes: { type: String, default: "" },
      resolvedAt: { type: Date, default: null },
    },
  },
  {
    timestamps: true,
  }
);

contentReportSchema.index(
  { reporterId: 1, targetType: 1, targetId: 1 },
  { unique: true }
);
contentReportSchema.index({ status: 1, priority: -1, createdAt: 1 });
contentReportSchema.index({ targetOwnerId: 1, status: 1 });

module.exports = mongoose.model("ContentReport", contentReportSchema);
