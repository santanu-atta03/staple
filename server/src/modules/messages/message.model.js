const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema(
  {
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
      index: true,
    },
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    clientTempId: {
      type: String,
      default: null,
    },
    text: {
      type: String,
      default: "",
      maxlength: 5000,
    },
    type: {
      type: String,
      enum: ["text", "image", "video", "audio", "file", "post_share"],
      default: "text",
    },
    mediaUrl: {
      type: String,
      default: null,
    },
    mediaMeta: {
      duration: { type: Number, default: 0 },
      fileName: { type: String, default: "" },
      mimeType: { type: String, default: "" },
      size: { type: Number, default: 0 },
    },
    replyTo: {
      messageId: { type: mongoose.Schema.Types.ObjectId, ref: "Message", default: null },
      text: { type: String, default: "" },
      senderId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      senderName: { type: String, default: "" },
    },
    forwarded: {
      type: Boolean,
      default: false,
    },
    reactions: [
      {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        emoji: { type: String, required: true },
      },
    ],
    deliveredTo: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    status: {
      type: String,
      enum: ["sent", "delivered", "read"],
      default: "sent",
    },
    isEdited: {
      type: Boolean,
      default: false,
    },
    editedAt: {
      type: Date,
      default: null,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    deletedFor: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  },
  {
    timestamps: true,
  }
);

messageSchema.index({ conversationId: 1, createdAt: -1, _id: -1 });
messageSchema.index(
  { conversationId: 1, senderId: 1, clientTempId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientTempId: { $type: "string" } },
  }
);

module.exports = mongoose.model("Message", messageSchema);
