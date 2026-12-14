const mongoose = require("mongoose");

const postSchema = new mongoose.Schema(
  {
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    content: {
      type: String,
      maxlength: 5000,
      default: "",
    },

    media: [
      {
        url: String,
        type: {
          type: String,
          enum: ["image", "video"],
        },
      },
    ],

    tags: {
      type: [String],
      default: [],
    },

    hashtags: {
      type: [String],
      default: [],
      index: true,
    },

    taggedUsers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        index: true,
      },
    ],

    mentions: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    mentionMetadata: [
      {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        username: { type: String },
        startIndex: { type: Number },
        endIndex: { type: Number },
      },
    ],

    hasMediaTags: {
      type: Boolean,
      default: false,
    },

    location: {
      type: String,
      maxlength: 120,
      default: "",
    },

    likesCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    reactionCounts: {
      like: { type: Number, default: 0, min: 0 },
      love: { type: Number, default: 0, min: 0 },
      haha: { type: Number, default: 0, min: 0 },
      wow: { type: Number, default: 0, min: 0 },
      sad: { type: Number, default: 0, min: 0 },
      fire: { type: Number, default: 0, min: 0 },
      clap: { type: Number, default: 0, min: 0 },
    },

    commentsCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    sharesCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    repostsCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    viewsCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    repostOf: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Post",
      default: null,
    },

    hideLikesCount: {
      type: Boolean,
      default: false,
    },

    commentFilterMode: {
      type: String,
      enum: ["everyone", "followers", "following", "none"],
      default: "everyone",
    },

    visibility: {
      type: String,
      enum: ["public", "followers", "private"],
      default: "public",
    },

    isDraft: {
      type: Boolean,
      default: false,
      index: true,
    },

    isArchived: {
      type: Boolean,
      default: false,
      index: true,
    },

    commentsDisabled: {
      type: Boolean,
      default: false,
    },

    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  },
);

postSchema.index({
  authorId: 1,
  createdAt: -1,
  _id: -1,
});

postSchema.index(
    {
        createdAt: -1,
        _id: -1,
    },
    {
    partialFilterExpression: {
      visibility: "public",
      isDeleted: false
    }
  }
);

module.exports = mongoose.model("Post", postSchema);
