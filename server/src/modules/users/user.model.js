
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
      typingIndicators: { type: Boolean, default: true },
      showFollowerCount: { type: Boolean, default: true },
      showVerifiedBadge: { type: Boolean, default: true },
      showStudioSound: { type: Boolean, default: true },
      allowMessagesFrom: {
        type: String,
        enum: ["everyone", "followers", "nobody"],
        default: "everyone",
      },
      allowGroupInvites: {
        type: String,
        enum: ["everyone", "followers", "nobody"],
        default: "everyone",
      },
      allowTagging: {
        type: String,
        enum: ["everyone", "followers", "nobody"],
        default: "everyone",
      },
      allowMentions: {
        type: String,
        enum: ["everyone", "followers", "nobody"],
        default: "everyone",
      },
    },

    tagPrivacy: {
      type: String,
      enum: ["everyone", "followers", "none"],
      default: "everyone",
    },

    requireTagApproval: {
      type: Boolean,
      default: false,
    },

    accountType: {
      type: String,
      enum: ["personal", "creator", "business"],
      default: "personal",
      index: true,
    },

    professionalProfile: {
      category: { type: String, trim: true, maxlength: 80, default: "" },
      displayCategoryOnProfile: { type: Boolean, default: true },
      displayContactInfoOnProfile: { type: Boolean, default: false },
      publicEmail: { type: String, trim: true, lowercase: true, maxlength: 120, default: "" },
      publicPhone: { type: String, trim: true, maxlength: 30, default: "" },
      businessAddress: {
        city: { type: String, trim: true, maxlength: 80, default: "" },
        state: { type: String, trim: true, maxlength: 80, default: "" },
        country: { type: String, trim: true, maxlength: 80, default: "" },
      },
      actionButtons: {
        type: [
          {
            type: {
              type: String,
              enum: [
                "book_now",
                "order_food",
                "reserve",
                "view_shop",
                "get_quote",
                "learn_more",
                "email",
                "call",
              ],
              required: true,
            },
            label: { type: String, trim: true, maxlength: 40, required: true },
            url: { type: String, trim: true, maxlength: 500, required: true },
            isActive: { type: Boolean, default: true },
          },
        ],
        default: [],
      },
      switchedAt: { type: Date, default: null },
    },

    verification: {
      isVerified: { type: Boolean, default: false, index: true },
      badgeType: {
        type: String,
        enum: ["none", "creator", "business", "official"],
        default: "none",
      },
      verifiedAt: { type: Date, default: null },
      verifiedByAdminId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },
      revokedAt: { type: Date, default: null },
      revocationReason: { type: String, default: null },
    },

    twoFactor: {
      enabled: { type: Boolean, default: false },
      secretEncrypted: { type: String, select: false, default: null },
      pendingSecretEncrypted: { type: String, select: false, default: null },
      backupCodes: {
        type: [
          {
            codeHash: { type: String, required: true },
            used: { type: Boolean, default: false },
            usedAt: { type: Date, default: null },
          },
        ],
        select: false,
        default: [],
      },
      enabledAt: { type: Date, default: null },
    },

    accountStatus: {
      state: {
        type: String,
        enum: ["active", "restricted", "suspended", "banned"],
        default: "active",
        index: true,
      },
      reason: { type: String, default: "" },
      restrictedUntil: { type: Date, default: null },
      trustScore: { type: Number, default: 100, min: 0, max: 100 },
      strikeCount: { type: Number, default: 0, min: 0 },
    },

    hiddenWords: {
      type: [String],
      default: [],
    },

    notificationChannels: {
      pushNotifications: { type: Boolean, default: true },
      emailNotifications: { type: Boolean, default: false },
      storyNotifications: { type: Boolean, default: true },
      peerSignals: { type: Boolean, default: false },
      quietHoursEnabled: { type: Boolean, default: false },
      quietHoursStart: { type: String, default: "22:00" },
      quietHoursEnd: { type: String, default: "07:00" },
      notificationSound: { type: Boolean, default: true },
      hidePreviewContent: { type: Boolean, default: false },
      showUnreadBadge: { type: Boolean, default: true },
    },

    appearanceSettings: {
      theme: {
        type: String,
        enum: ["light", "dark", "system", "editorial", "warm", "monochrome"],
        default: "light",
      },
      accentColor: {
        type: String,
        enum: ["coral", "indigo", "emerald", "amber", "slate"],
        default: "coral",
      },
      fontSize: {
        type: String,
        enum: ["compact", "standard", "large", "xl"],
        default: "standard",
      },
      density: {
        type: String,
        enum: ["comfortable", "compact"],
        default: "comfortable",
      },
      highContrastBorders: { type: Boolean, default: false },
      reduceAnimations: { type: Boolean, default: false },
    },

    accessibilitySettings: {
      largerText: { type: Boolean, default: false },
      reducedMotion: { type: Boolean, default: false },
      highContrast: { type: Boolean, default: false },
      screenReaderHints: { type: Boolean, default: true },
      alwaysShowCaptions: { type: Boolean, default: true },
      keyboardShortcuts: { type: Boolean, default: true },
    },

    languageSettings: {
      language: {
        type: String,
        enum: ["en", "es", "fr", "de", "ja"],
        default: "en",
      },
      dateFormat: {
        type: String,
        enum: ["auto", "MM/DD/YYYY", "DD/MM/YYYY", "YYYY-MM-DD"],
        default: "auto",
      },
      timeFormat: {
        type: String,
        enum: ["12h", "24h"],
        default: "12h",
      },
    },

    contentSettings: {
      feedQuality: { type: String, default: "lossless" },
      defaultFeed: {
        type: String,
        enum: ["for-you", "following", "chronological"],
        default: "for-you",
      },
      hideSuggestedPosts: { type: Boolean, default: false },
      dataSaverMode: { type: Boolean, default: false },
      imageQuality: {
        type: String,
        enum: ["auto", "high", "data-saver"],
        default: "auto",
      },
      losslessAudio: { type: Boolean, default: true },
      autoplayMedia: { type: Boolean, default: true },
      sensitiveContentFilter: { type: Boolean, default: true },
      mutedWords: { type: [String], default: [] },
      preferredTopics: { type: [String], default: [] },
      mutedAccounts: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      hiddenPostIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Post" }],
    },
  },
  {
    timestamps: true,
  }
);

userSchema.index({ isActive: 1, deletedAt: 1, emailVerified: 1 });
userSchema.index({ username: 1, isActive: 1, isSuspended: 1, deletedAt: 1 });
userSchema.index({ fullName: 1 });

module.exports = mongoose.model("User", userSchema);
