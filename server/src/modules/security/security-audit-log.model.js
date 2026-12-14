const mongoose = require("mongoose");

const securityAuditLogSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    eventType: {
      type: String,
      enum: [
        "login_success",
        "login_failed",
        "login_new_device",
        "2fa_enabled",
        "2fa_disabled",
        "2fa_backup_used",
        "password_changed",
        "session_revoked",
        "sessions_revoked_all",
        "spam_blocked",
        "account_restricted",
        "account_suspended",
        "account_restored",
        "data_export_requested",
      ],
      required: true,
    },
    ipAddress: { type: String, default: "" },
    userAgent: { type: String, default: "" },
    location: { type: String, default: "" },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: false,
  }
);

securityAuditLogSchema.index({ userId: 1, createdAt: -1 });
securityAuditLogSchema.index({ eventType: 1, createdAt: -1 });

module.exports = mongoose.model("SecurityAuditLog", securityAuditLogSchema);
