const mongoose = require('mongoose');

const adminActionLogSchema = new mongoose.Schema({
  adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  action: { type: String, required: true }, // e.g., 'suspendUser', 'deletePost'
  targetId: { type: mongoose.Schema.Types.ObjectId }, // optional reference to affected document
  details: { type: mongoose.Schema.Types.Mixed }, // arbitrary payload
  ipAddress: { type: String },
  userAgent: { type: String },
}, { timestamps: true });

// No updates or deletes allowed via API — enforce immutability in controller.
adminActionLogSchema.index({ adminId: 1, createdAt: -1 });
adminActionLogSchema.index({ action: 1, createdAt: -1 });
adminActionLogSchema.index({ targetId: 1 });

module.exports = mongoose.model('AdminActionLog', adminActionLogSchema);
