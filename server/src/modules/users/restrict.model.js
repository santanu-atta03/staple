const mongoose = require("mongoose");

const restrictSchema = new mongoose.Schema(
  {
    restricterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    restrictedId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
  },
  { timestamps: true }
);

restrictSchema.index({ restricterId: 1, restrictedId: 1 }, { unique: true });

module.exports = mongoose.model("Restrict", restrictSchema);
