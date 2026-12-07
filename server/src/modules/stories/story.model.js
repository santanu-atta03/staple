const mongoose = require("mongoose");

const interactiveStickerSchema = new mongoose.Schema({
  stickerId: { type: String, required: true },
  type: {
    type: String,
    enum: ["poll", "question", "quiz", "emoji_slider", "link"],
    required: true,
  },
  question: { type: String, maxlength: 200, default: "" },
  options: { type: [String], default: [] },
  correctIndex: { type: Number, default: null },
  emoji: { type: String, default: "😍" },
  url: { type: String, maxlength: 500, default: "" },
});

// A single story "slide" (one per upload)
const storySlideSchema = new mongoose.Schema({
  mediaUrl: { type: String, default: "" },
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
  interactiveStickers: { type: [interactiveStickerSchema], default: [] },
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

    // 24-hour expiry (no auto-deleting TTL so archived stories & highlights remain intact)
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
    },

    // Privacy: "public" | "followers" | "close_friends"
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

    isArchived: { type: Boolean, default: false },
    archivedAt: { type: Date, default: null },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// Sorted tray & archive queries
storySchema.index({ authorId: 1, expiresAt: -1 });
storySchema.index({ expiresAt: 1, isActive: 1, isArchived: 1 });

module.exports = mongoose.model("Story", storySchema);
