
const mongoose = require("mongoose");

const commentSchema = new mongoose.Schema(
  {
    postId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Post",
      required: true,
    },

    targetType: {
      type: String,
      enum: ["Post", "Reel"],
      default: "Post",
    },

    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    content: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2200,
    },

    media: {
      url: { type: String, default: "" },
      publicId: { type: String, default: "" },
      type: { type: String, default: "" },
      width: { type: Number, default: 0 },
      height: { type: Number, default: 0 },
    },

    parentCommentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Comment",
      default: null,
    },

    rootCommentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Comment",
      default: null,
    },

    replyToUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    likesCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    repliesCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    score: {
      type: Number,
      default: 0,
    },

    isPinned: {
      type: Boolean,
      default: false,
    },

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

    hashtags: {
      type: [String],
      default: [],
    },

    isEdited: {
      type: Boolean,
      default: false,
    },

    editedAt: {
      type: Date,
      default: null,
    },

    isHidden: {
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
  }
);

commentSchema.index({
  postId: 1,
  parentCommentId: 1,
  isPinned: -1,
  score: -1,
  createdAt: -1,
  _id: -1,
});

commentSchema.index({
  targetType: 1,
  targetId: 1,
  parentCommentId: 1,
  isPinned: -1,
  score: -1,
  createdAt: -1,
});

commentSchema.index({
  rootCommentId: 1,
  createdAt: 1,
});

commentSchema.index({
  parentCommentId: 1,
  createdAt: 1,
});

commentSchema.index({
  userId: 1,
  createdAt: -1,
});

module.exports = mongoose.model("Comment", commentSchema);
