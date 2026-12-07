const mongoose = require("mongoose");

const storyStickerResponseSchema = new mongoose.Schema(
  {
    storyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Story",
      required: true,
      index: true,
    },
    stickerId: {
      type: String,
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    type: {
      type: String,
      enum: ["poll", "question", "quiz", "emoji_slider"],
      required: true,
    },
    value: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
  },
  { timestamps: true }
);

storyStickerResponseSchema.index(
  { storyId: 1, stickerId: 1, userId: 1 },
  { unique: true }
);

module.exports = mongoose.model("StoryStickerResponse", storyStickerResponseSchema);
