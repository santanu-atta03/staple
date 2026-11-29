const mongoose = require("mongoose");

// Close Friends list – each document is a "follower → friend" edge
const closeFriendSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    friendId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true }
);

closeFriendSchema.index({ ownerId: 1, friendId: 1 }, { unique: true });

module.exports = mongoose.model("CloseFriend", closeFriendSchema);
