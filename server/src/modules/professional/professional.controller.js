const { z } = require("zod");
const professionalService = require("./professional.service");
const verificationService = require("./verification.service");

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

const switchAccountSchema = z.object({
  accountType: z.enum(["personal", "creator", "business"]),
  category: z.string().max(80).optional(),
  displayCategoryOnProfile: z.boolean().optional(),
  confirmDowngrade: z.boolean().optional(),
});

const updateProfileSchema = z.object({
  category: z.string().max(80).optional(),
  displayCategoryOnProfile: z.boolean().optional(),
  displayContactInfoOnProfile: z.boolean().optional(),
  publicEmail: z.union([z.string().email(), z.literal("")]).optional(),
  publicPhone: z.string().max(30).optional(),
  businessAddress: z
    .object({
      city: z.string().max(80).optional(),
      state: z.string().max(80).optional(),
      country: z.string().max(80).optional(),
    })
    .optional(),
  actionButtons: z
    .array(
      z.object({
        type: z.enum(professionalService.ALLOWED_BUTTON_TYPES),
        label: z.string().min(1).max(40),
        url: z.string().min(1).max(500),
        isActive: z.boolean().optional(),
      })
    )
    .optional(),
});

const telemetrySchema = z.object({
  eventType: z.enum(["profile_visit", "link_click", "action_button_click"]),
  buttonType: z.string().max(40).optional(),
});

const applyVerificationSchema = z.object({
  requestedBadgeType: z.enum(["creator", "business", "official"]),
  legalFullName: z.string().min(2).max(120),
  knownAs: z.string().max(100).optional(),
  category: z.string().min(2).max(80),
  country: z.string().min(2).max(80),
  documentType: z.enum([
    "government_id",
    "passport",
    "drivers_license",
    "business_registration",
    "tax_filing",
  ]),
  documentFrontUrl: z.string().min(5),
  documentBackUrl: z.string().optional(),
  selfieWithIdUrl: z.string().optional(),
  notabilityLinks: z
    .array(
      z.object({
        url: z.string().url(),
        description: z.string().max(200).optional(),
      })
    )
    .max(5)
    .optional(),
});

const reviewVerificationSchema = z.object({
  action: z.enum(["approve", "reject"]),
  badgeType: z.enum(["creator", "business", "official"]).optional(),
  reviewNotes: z.string().max(1000).optional(),
  rejectionReason: z.string().max(500).optional(),
  cooldownDays: z.number().int().min(1).max(365).optional(),
});

const revokeVerificationSchema = z.object({
  revocationReason: z.string().min(3).max(500),
});

exports.getCategories = (req, res) => {
  res.json({ success: true, categories: professionalService.PROFESSIONAL_CATEGORIES });
};

exports.switchAccount = async (req, res, next) => {
  try {
    const data = validateBody(switchAccountSchema, req.body);
    const result = await professionalService.switchAccountType({
      userId: getActorId(req),
      ...data,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.updateProfessionalProfile = async (req, res, next) => {
  try {
    const data = validateBody(updateProfileSchema, req.body);
    const result = await professionalService.updateProfessionalProfile({
      userId: getActorId(req),
      updates: data,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.recordTelemetry = async (req, res, next) => {
  try {
    const data = validateBody(telemetrySchema, req.body);
    const result = await professionalService.recordTelemetry({
      creatorId: req.params.creatorId,
      viewerId: getActorId(req),
      ipAddress: req.ip || "anon",
      eventType: data.eventType,
      buttonType: data.buttonType,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.getAnalyticsOverview = async (req, res, next) => {
  try {
    const overview = await professionalService.getAnalyticsOverview({
      creatorId: getActorId(req),
      range: req.query.range || "7d",
    });
    res.json({ success: true, overview });
  } catch (err) {
    next(err);
  }
};

exports.getAnalyticsTimeseries = async (req, res, next) => {
  try {
    const series = await professionalService.getAnalyticsTimeseries({
      creatorId: getActorId(req),
      range: req.query.range || "7d",
    });
    res.json({ success: true, series });
  } catch (err) {
    next(err);
  }
};

exports.getTopContent = async (req, res, next) => {
  try {
    const items = await professionalService.getTopContent({
      creatorId: getActorId(req),
      range: req.query.range || "30d",
      type: req.query.type || "all",
      sort: req.query.sort || "engagement",
      limit: req.query.limit || 10,
    });
    res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
};

exports.getAudienceInsights = async (req, res, next) => {
  try {
    const audience = await professionalService.getAudienceInsights({
      creatorId: getActorId(req),
    });
    res.json({ success: true, audience });
  } catch (err) {
    next(err);
  }
};

exports.getVerificationStatus = async (req, res, next) => {
  try {
    const result = await verificationService.getVerificationStatus({
      userId: getActorId(req),
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.applyForVerification = async (req, res, next) => {
  try {
    const data = validateBody(applyVerificationSchema, req.body);
    const requestDoc = await verificationService.applyForVerification({
      userId: getActorId(req),
      payload: data,
    });
    res.status(201).json({ success: true, request: requestDoc });
  } catch (err) {
    next(err);
  }
};

exports.withdrawVerification = async (req, res, next) => {
  try {
    const doc = await verificationService.withdrawVerification({
      userId: getActorId(req),
      requestId: req.params.requestId,
    });
    res.json({ success: true, request: doc });
  } catch (err) {
    next(err);
  }
};

exports.adminListVerificationRequests = async (req, res, next) => {
  try {
    const { status = "pending", cursor = null, limit = 20 } = req.query;
    const result = await verificationService.adminListRequests({
      status,
      cursor,
      limit,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.adminReviewVerificationRequest = async (req, res, next) => {
  try {
    const data = validateBody(reviewVerificationSchema, req.body);
    const result = await verificationService.adminReviewRequest({
      adminId: getActorId(req),
      requestId: req.params.requestId,
      ...data,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

exports.adminRevokeVerification = async (req, res, next) => {
  try {
    const data = validateBody(revokeVerificationSchema, req.body);
    const result = await verificationService.adminRevokeVerification({
      adminId: getActorId(req),
      targetUserId: req.params.userId,
      revocationReason: data.revocationReason,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};
