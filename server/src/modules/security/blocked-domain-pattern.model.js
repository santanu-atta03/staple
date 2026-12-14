const mongoose = require("mongoose");

const blockedDomainOrPatternSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ["domain", "keyword", "regex"],
      required: true,
    },
    value: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 200,
    },
    severity: {
      type: String,
      enum: ["block", "flag_for_review"],
      default: "block",
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 300,
      default: "",
    },
    addedByAdminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

module.exports = mongoose.model(
  "BlockedDomainOrPattern",
  blockedDomainOrPatternSchema
);
