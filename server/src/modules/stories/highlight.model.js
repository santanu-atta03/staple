const mongoose = require("mongoose");

// Story Highlight – a named collection of story slides saved permanently on a profile
const highlightSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    title: { type: String, required: true, maxlength: 50 },

    // Cover image URL (can be overridden by owner)
    coverUrl: { type: String, default: "" },

    // Ordered list of story IDs included in this highlight
    storyIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Story" }],

    // Sorted position for profile display
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

highlightSchema.index({ ownerId: 1, sortOrder: 1 });

module.exports = mongoose.model("Highlight", highlightSchema);
