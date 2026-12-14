const mongoose = require("mongoose");

const NOTIFICATION_TYPES = [
  "LIKE",
  "COMMENT",
  "REPLY",
  "MENTION",
  "TAG_REQUEST",
  "TAGGED_IN_POST",
  "TAG_APPROVED",
  "VERIFICATION_APPROVED",
  "VERIFICATION_REJECTED",
  "VERIFICATION_REVOKED",
  "CREATOR_MILESTONE",
  "COMMENT_LIKE",
  "FOLLOW",
  "FOLLOW_REQUEST",
  "FOLLOW_ACCEPT",
  "MESSAGE",
  // Phase 28 normalized aliases
  "like",
  "reaction",
  "comment",
  "reply",
  "mention",
  "tag_request",
  "tagged",
  "follow",
  "follow_request",
  "dm_message",
  "story_reply",
  "live_started",
  "subscription_new",
  "tip_received",
  "payout_status",
  "verification_status",
  "security_alert",
  "system",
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

    actorIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    latestActorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    actorsCount: {
      type: Number,
      default: 1,
      min: 1,
    },

    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
    },

    groupKey: {
      type: String,
      default: null,
      index: true,
    },

    targetType: {
      type: String,
      enum: [
        "Post",
        "Reel",
        "Story",
        "Comment",
        "LiveStream",
        "Conversation",
        "User",
        "Subscription",
        "Payout",
        "VerificationRequest",
        null,
      ],
      default: null,
    },

    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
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

    previewText: {
      type: String,
      maxlength: 200,
      default: "",
    },

    previewThumbnailUrl: {
      type: String,
      default: "",
    },

    deepLink: {
      type: String,
      default: "/notifications",
    },

    priority: {
      type: String,
      enum: ["low", "normal", "high", "critical"],
      default: "normal",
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

    readAt: {
      type: Date,
      default: null,
    },

    isSeen: {
      type: Boolean,
      default: false,
    },

    channelsDispatched: {
      inApp: { type: Boolean, default: true },
      push: { type: Boolean, default: false },
      email: { type: Boolean, default: false },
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

// Unread & unseen badge queries
notificationSchema.index({
  recipientId: 1,
  isRead: 1,
  createdAt: -1,
});
notificationSchema.index({
  recipientId: 1,
  isSeen: 1,
});
notificationSchema.index({
  recipientId: 1,
  groupKey: 1,
  isRead: 1,
  updatedAt: -1,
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
