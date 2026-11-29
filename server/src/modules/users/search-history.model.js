const mongoose = require("mongoose");

const searchHistorySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    query: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    type: {
      type: String,
      enum: ["all", "people", "post", "hashtag"],
      default: "all",
    },
    targetUsername: {
      type: String,
      default: "",
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

searchHistorySchema.index({ userId: 1, updatedAt: -1 });
searchHistorySchema.index({ userId: 1, query: 1, type: 1 }, { unique: true });

module.exports = mongoose.model("SearchHistory", searchHistorySchema);
