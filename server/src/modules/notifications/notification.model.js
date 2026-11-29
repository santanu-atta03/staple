const mongoose = require("mongoose");

const NOTIFICATION_TYPES = [
  "LIKE",
  "COMMENT",
  "REPLY",
  "MENTION",
  "COMMENT_LIKE",
  "FOLLOW",
  "FOLLOW_REQUEST",
  "FOLLOW_ACCEPT",
  "MESSAGE",
];

const notificationSchema = new mongoose.Schema(
  {
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
    },

    // entityId is the primary related document (Post, Comment, Conversation, User)
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    commentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Comment",
      default: null,
    },

    // For MESSAGE type: reference to the conversation
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      default: null,
    },

    // Extra metadata (preview text, thumbnail, etc.)
    meta: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    isRead: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

// Primary list query: get a user's notifications newest first
notificationSchema.index({
  recipientId: 1,
  createdAt: -1,
  _id: -1,
});

// Unread badge query
notificationSchema.index({
  recipientId: 1,
  isRead: 1,
});

// Partial unique index to deduplicate social-graph events
// (one FOLLOW / FOLLOW_REQUEST / FOLLOW_ACCEPT notification per actor→recipient pair)
notificationSchema.index(
  { recipientId: 1, actorId: 1, type: 1 },
  {
    unique: true,
    partialFilterExpression: {
      type: { $in: ["FOLLOW", "FOLLOW_REQUEST", "FOLLOW_ACCEPT"] },
    },
  }
);

module.exports = mongoose.model("Notification", notificationSchema);
module.exports.NOTIFICATION_TYPES = NOTIFICATION_TYPES;
