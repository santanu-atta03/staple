const { z } = require("zod");
const User = require("../users/user.model");
const authService = require("../auth/auth.service");
const twoFactorService = require("./two-factor.service");
const sessionService = require("./session.service");
const moderationService = require("./moderation.service");

const getActorId = (req) => req.user?._id || req.user?.id || req.user?.userId || null;

const validateBody = (schema, body) => {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const err = new Error(parsed.error.issues?.[0]?.message || "Invalid input");
    err.statusCode = 400;
    throw err;
  }
  return parsed.data;
};

const passwordOnlySchema = z.object({
  password: z.string().min(1),
});

const verifySetupSchema = z.object({
  code: z.string().min(6).max(10),
});

const challengeSchema = z.object({
  preAuthToken: z.string().min(10),
  code: z.string().min(6).max(16),
  rememberMe: z.boolean().optional(),
});

const passwordAndCodeSchema = z.object({
  password: z.string().min(1),
  code: z.string().min(6).max(16),
});

const hiddenWordsSchema = z.object({
  hiddenWords: z.array(z.string().max(60)).max(100),
});

const submitReportSchema = z.object({
  targetType: z.enum(["Post", "Reel", "Story", "Comment", "Message", "LiveStream", "User"]),
  targetId: z.string().min(1),
  reason: z.enum([
    "spam",
    "harassment_or_hate",
    "nudity_or_sexual",
    "violence_or_dangerous",
    "scam_or_phishing",
    "impersonation",
    "intellectual_property",
    "misinformation",
    "other",
  ]),
  details: z.string().max(1000).optional(),
});

const resolveReportSchema = z.object({
  status: z.enum(["under_review", "action_taken", "dismissed"]),
  action: z
    .enum([
      "none",
      "content_removed",
      "warning_issued",
      "temp_restriction_24h",
      "temp_restriction_7d",
      "account_suspended",
      "account_banned",
    ])
    .optional(),
  notes: z.string().max(500).optional(),
});

const blocklistSchema = z.object({
  type: z.enum(["domain", "keyword", "regex"]),
  value: z.string().min(2).max(200),
  severity: z.enum(["block", "flag_for_review"]).optional(),
  reason: z.string().max(300).optional(),
});

exports.get2FAStatus = async (req, res, next) => {
  try {
    const user = await User.findById(getActorId(req))
      .select("twoFactor.enabled twoFactor.enabledAt")
      .lean();
    res.json({
      success: true,
      enabled: Boolean(user?.twoFactor?.enabled),
      enabledAt: user?.twoFactor?.enabledAt || null,
    });
  } catch (err) {
    next(err);
  }
};

exports.setup2FA = async (req, res, next) => {
  try {
    const data = validateBody(passwordOnlySchema, req.body);
    const result = await twoFactorService.setup2FA({
      userId: getActorId(req),
      password: data.password,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.verifySetup2FA = async (req, res, next) => {
  try {
    const data = validateBody(verifySetupSchema, req.body);
    const result = await twoFactorService.verifySetup2FA({
      userId: getActorId(req),
      code: data.code,
      ipAddress: req.ip || "",
      userAgent: req.headers["user-agent"] || "",
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.challenge2FA = async (req, res, next) => {
  try {
    const data = validateBody(challengeSchema, req.body);
    const userId = twoFactorService.verifyPreAuthToken(data.preAuthToken);
    const user = await User.findById(userId).select(
      "+twoFactor.secretEncrypted +twoFactor.backupCodes"
    );
    if (!user || !user.twoFactor?.enabled) {
      return res.status(401).json({ success: false, message: "2FA not active" });
    }

    await twoFactorService.verifyChallengeCodeForUser(
      user,
      data.code,
      req.ip || "",
      req.headers["user-agent"] || ""
    );

    user.lastLoginAt = new Date();
    await user.save();

    const meta = {
      userAgent: req.headers["user-agent"] || "Unknown device",
      ipAddress: req.ip || "",
      rememberMe: data.rememberMe !== false,
    };
    const sessionBundle = await authService.createSession(user._id, meta);
    sessionService.recordLoginAudit({ userId: user._id, meta }).catch(() => {});

    res.json({
      success: true,
      user: {
        id: user._id.toString(),
        username: user.username,
        email: user.email,
        name: user.fullName || user.username,
        avatar: user.avatar || "/default-avatar.svg",
        role: user.role || "user",
        adminRoles: user.adminRoles || [],
      },
      ...sessionBundle,
    });
  } catch (err) {
    next(err);
  }
};

exports.regenerateBackupCodes = async (req, res, next) => {
  try {
    const data = validateBody(passwordAndCodeSchema, req.body);
    const result = await twoFactorService.regenerateBackupCodes({
      userId: getActorId(req),
      password: data.password,
      code: data.code,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.disable2FA = async (req, res, next) => {
  try {
    const data = validateBody(passwordAndCodeSchema, req.body);
    const result = await twoFactorService.disable2FA({
      userId: getActorId(req),
      password: data.password,
      code: data.code,
      currentSessionId: req.user?.sessionId || null,
      ipAddress: req.ip || "",
      userAgent: req.headers["user-agent"] || "",
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.listSessions = async (req, res, next) => {
  try {
    const sessions = await sessionService.listActiveSessions(
      getActorId(req),
      req.user?.sessionId || null
    );
    res.json({ success: true, sessions });
  } catch (err) {
    next(err);
  }
};

exports.revokeSession = async (req, res, next) => {
  try {
    const result = await sessionService.revokeSession({
      userId: getActorId(req),
      sessionId: req.params.sessionId,
      ipAddress: req.ip || "",
      userAgent: req.headers["user-agent"] || "",
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.revokeAllOtherSessions = async (req, res, next) => {
  try {
    const result = await sessionService.revokeAllOtherSessions({
      userId: getActorId(req),
      currentSessionId: req.user?.sessionId || null,
      ipAddress: req.ip || "",
      userAgent: req.headers["user-agent"] || "",
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.getAuditLogs = async (req, res, next) => {
  try {
    const { cursor = null, limit = 20 } = req.query;
    const result = await sessionService.getAuditLogs({
      userId: getActorId(req),
      cursor,
      limit,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.getHiddenWords = async (req, res, next) => {
  try {
    const hiddenWords = await sessionService.getHiddenWords(getActorId(req));
    res.json({ success: true, hiddenWords });
  } catch (err) {
    next(err);
  }
};

exports.updateHiddenWords = async (req, res, next) => {
  try {
    const data = validateBody(hiddenWordsSchema, req.body);
    const hiddenWords = await sessionService.updateHiddenWords(
      getActorId(req),
      data.hiddenWords
    );
    res.json({ success: true, hiddenWords });
  } catch (err) {
    next(err);
  }
};

exports.submitReport = async (req, res, next) => {
  try {
    const data = validateBody(submitReportSchema, req.body);
    const report = await moderationService.submitReport({
      reporterId: getActorId(req),
      ...data,
    });
    res.status(201).json({ success: true, report });
  } catch (err) {
    next(err);
  }
};

exports.getMyReports = async (req, res, next) => {
  try {
    const reports = await moderationService.getMyReports(getActorId(req));
    res.json({ success: true, reports });
  } catch (err) {
    next(err);
  }
};

exports.adminListReports = async (req, res, next) => {
  try {
    const {
      status = "pending",
      priority = "",
      targetType = "",
      cursor = null,
      limit = 20,
    } = req.query;
    const result = await moderationService.adminListReports({
      status,
      priority,
      targetType,
      cursor,
      limit,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.adminResolveReport = async (req, res, next) => {
  try {
    const data = validateBody(resolveReportSchema, req.body);
    const report = await moderationService.adminResolveReport({
      adminId: getActorId(req),
      reportId: req.params.reportId,
      ...data,
    });
    res.json({ success: true, report });
  } catch (err) {
    next(err);
  }
};

exports.adminListBlocklist = async (req, res, next) => {
  try {
    const items = await moderationService.listBlocklist();
    res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
};

exports.adminAddBlocklist = async (req, res, next) => {
  try {
    const data = validateBody(blocklistSchema, req.body);
    const entry = await moderationService.addBlocklistEntry({
      adminId: getActorId(req),
      ...data,
    });
    res.status(201).json({ success: true, entry });
  } catch (err) {
    next(err);
  }
};

exports.adminRemoveBlocklist = async (req, res, next) => {
  try {
    const result = await moderationService.removeBlocklistEntry(req.params.id);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};
