const mongoose = require("mongoose");

// A single story "slide" (one per upload)
const storySlideSchema = new mongoose.Schema({
  mediaUrl: { type: String, required: true },
  mediaType: { type: String, enum: ["image", "video", "text"], default: "image" },
  thumbnailUrl: { type: String, default: null },
  duration: { type: Number, default: 5 }, // seconds to display
  // Text overlay / caption
  caption: { type: String, maxlength: 500, default: "" },
  // Text-only story styling
  textContent: { type: String, maxlength: 300, default: "" },
  bgColor: { type: String, default: "#1a1a1a" },
  textColor: { type: String, default: "#ffffff" },
  // Stickers / emoji overlay
  sticker: { type: String, default: "" },
  // Location
  location: { type: String, maxlength: 100, default: "" },
  // Mentions: list of User ObjectIds
  mentions: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
});

const storySchema = new mongoose.Schema(
  {
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    slides: { type: [storySlideSchema], default: [] },

    // 24-hour expiry
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
      index: { expireAfterSeconds: 0 }, // MongoDB TTL auto-delete
    },

    // Privacy: "public" | "followers" | "close_friends" | "custom_hide"
    audience: {
      type: String,
      enum: ["public", "followers", "close_friends"],
      default: "followers",
    },

    // Users hidden from this story
    hiddenFrom: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],

    // Reply restrictions
    allowReplies: {
      type: String,
      enum: ["everyone", "followers", "none"],
      default: "everyone",
    },

    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// Sorted tray query: active stories by author newest first
storySchema.index({ authorId: 1, expiresAt: 1 });
storySchema.index({ expiresAt: 1, isActive: 1 });

module.exports = mongoose.model("Story", storySchema);
