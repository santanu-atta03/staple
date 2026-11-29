
const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      minlength: 3,
      maxlength: 30,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    passwordHash: {
      type: String,
      select: false,
    },

    fullName: {
      type: String,
      trim: true,
      maxlength: 60,
      default: "",
    },

    emailVerified: {
      type: Boolean,
      default: false,
    },

    googleSubject: {
      type: String,
      unique: true,
      sparse: true,
      select: false,
    },

    appleSubject: {
      type: String,
      unique: true,
      sparse: true,
      select: false,
    },

    bio: {
      type: String,
      maxlength: 250,
      default: "",
    },

    website: {
      type: String,
      maxlength: 2048,
      default: "",
    },

    location: {
      type: String,
      maxlength: 120,
      default: "",
    },

    pronouns: {
      type: String,
      maxlength: 40,
      default: "",
    },

    cover: {
      type: String,
      default: "",
    },

    avatar: {
      type: String,
      default: "/default-avatar.svg",
    }, 

    followersCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    followingCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    isPrivate: {
      type: Boolean,
      default: false,
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    isSuspended: {
      type: Boolean,
      default: false,
    },

    role: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
    },
    // Administrative roles for fine‑grained access control. A user can have multiple admin roles.
    // Possible values: SuperAdmin, Admin, Moderator, Support, AnalyticsViewer
    adminRoles: {
      type: [String],
      enum: ["SuperAdmin", "Admin", "Moderator", "Support", "AnalyticsViewer"],
      default: [],
    },

    deactivatedAt: {
      type: Date,
      default: null,
    },

    deletedAt: {
      type: Date,
      default: null,
    },

    lastLoginAt: {
      type: Date,
      default: null,
    },

    phone: {
      type: String,
      trim: true,
      maxlength: 30,
      default: "",
    },

    birthDate: {
      type: String,
      trim: true,
      maxlength: 30,
      default: "",
    },

    twoFactorAuth: {
      type: Boolean,
      default: false,
    },

    privacySettings: {
      storyReplies: { type: Boolean, default: true },
      activeStatus: { type: Boolean, default: true },
      readReceipts: { type: Boolean, default: true },
      showFollowerCount: { type: Boolean, default: true },
      showVerifiedBadge: { type: Boolean, default: true },
      showStudioSound: { type: Boolean, default: true },
      allowMessagesFrom: {
        type: String,
        enum: ["everyone", "followers", "nobody"],
        default: "everyone",
      },
      allowTagging: {
        type: String,
        enum: ["everyone", "followers", "nobody"],
        default: "everyone",
      },
    },

    notificationChannels: {
      pushNotifications: { type: Boolean, default: true },
      emailNotifications: { type: Boolean, default: false },
      storyNotifications: { type: Boolean, default: true },
      peerSignals: { type: Boolean, default: false },
    },

    appearanceSettings: {
      theme: { type: String, default: "editorial" },
      fontSize: { type: String, default: "standard" },
      highContrastBorders: { type: Boolean, default: false },
      reduceAnimations: { type: Boolean, default: false },
    },

    contentSettings: {
      feedQuality: { type: String, default: "lossless" },
      losslessAudio: { type: Boolean, default: true },
      autoplayMedia: { type: Boolean, default: true },
      sensitiveContentFilter: { type: Boolean, default: true },
      mutedWords: { type: [String], default: [] },
    },
  },
  {
    timestamps: true,
  }
);

userSchema.index({ isActive: 1, deletedAt: 1, emailVerified: 1 });

module.exports = mongoose.model("User", userSchema);
