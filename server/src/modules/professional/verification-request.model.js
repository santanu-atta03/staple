const mongoose = require("mongoose");

const verificationRequestSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    requestedBadgeType: {
      type: String,
      enum: ["creator", "business", "official"],
      required: true,
    },
    legalFullName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    knownAs: {
      type: String,
      trim: true,
      maxlength: 100,
      default: "",
    },
    category: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    country: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    documentType: {
      type: String,
      enum: [
        "government_id",
        "passport",
        "drivers_license",
        "business_registration",
        "tax_filing",
      ],
      required: true,
    },
    // Stored in restricted/private folder, never exposed in public serializers
    documentFrontUrl: {
      type: String,
      required: true,
      trim: true,
    },
    documentBackUrl: {
      type: String,
      trim: true,
      default: "",
    },
    selfieWithIdUrl: {
      type: String,
      trim: true,
      default: "",
    },
    notabilityLinks: {
      type: [
        {
          url: { type: String, required: true, trim: true },
          description: { type: String, trim: true, maxlength: 200, default: "" },
        },
      ],
      validate: [(v) => !v || v.length <= 5, "Maximum 5 notability links allowed"],
      default: [],
    },
    status: {
      type: String,
      enum: ["pending", "under_review", "approved", "rejected", "withdrawn"],
      default: "pending",
      index: true,
    },
    reviewerAdminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewNotes: {
      type: String,
      maxlength: 1000,
      default: "",
    },
    rejectionReason: {
      type: String,
      maxlength: 500,
      default: "",
    },
    cooldownUntil: {
      type: Date,
      default: null,
    },
    submittedAt: {
      type: Date,
      default: Date.now,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

verificationRequestSchema.index({ status: 1, submittedAt: 1 });
verificationRequestSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model("VerificationRequest", verificationRequestSchema);
