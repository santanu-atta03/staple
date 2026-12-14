const mongoose = require("mongoose");

const profileInteractionEventSchema = new mongoose.Schema(
  {
    creatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    viewerKey: {
      type: String,
      required: true,
    },
    eventType: {
      type: String,
      enum: ["profile_visit", "link_click", "action_button_click"],
      required: true,
    },
    buttonType: {
      type: String,
      default: "",
    },
    dateKey: {
      type: String,
      required: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: false,
  }
);

profileInteractionEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 2592000 });
profileInteractionEventSchema.index(
  { creatorId: 1, viewerKey: 1, eventType: 1, dateKey: 1, buttonType: 1 },
  { unique: true }
);

module.exports = mongoose.model("ProfileInteractionEvent", profileInteractionEventSchema);
