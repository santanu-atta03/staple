const mongoose = require('mongoose');

const platformSettingsSchema = new mongoose.Schema({
  registrationEnabled: { type: Boolean, default: true },
  maintenanceMode: { type: Boolean, default: false },
  uploadMaxSizeMB: { type: Number, default: 50 },
  announcement: { type: String, default: '' },
  verificationEnabled: { type: Boolean, default: true },
  allowMessagesFrom: { type: String, enum: ['everyone', 'followers'], default: 'everyone' },
  maxPostMediaFiles: { type: Number, default: 10 },
}, { timestamps: true });

module.exports = mongoose.model('PlatformSettings', platformSettingsSchema);
