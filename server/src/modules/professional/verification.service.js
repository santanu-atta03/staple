const mongoose = require("mongoose");
const User = require("../users/user.model");
const Post = require("../posts/post.model");
const VerificationRequest = require("./verification-request.model");
const AdminActionLog = require("../admin/adminActionLog.model");
const notificationService = require("../notifications/notification.service");
const { getIO } = require("../../config/socket");

const CHECKMARK_REGEX = /[✔✓☑✅✖✗]/g;

const stripSpoofChars = (str = "") =>
  String(str).replace(CHECKMARK_REGEX, "").trim();

const emitUserEvent = (userId, event, payload) => {
  try {
    const io = getIO();
    if (io) io.to(`user:${userId}`).emit(event, payload);
  } catch {
    // Socket may be uninitialized in tests
  }
};

const getVerificationStatus = async ({ userId }) => {
  const [user, latestRequest, postsCount] = await Promise.all([
    User.findById(userId)
      .select("verification emailVerified avatar bio createdAt followersCount accountType")
      .lean(),
    VerificationRequest.findOne({ userId })
      .sort({ createdAt: -1 })
      .select("-documentFrontUrl -documentBackUrl -selfieWithIdUrl")
      .lean(),
    Post.countDocuments({ authorId: userId, isDeleted: { $ne: true }, isDraft: { $ne: true } }),
  ]);

  if (!user) {
    const err = new Error("User not found");
    err.statusCode = 404;
    throw err;
  }

  const eligibility = {
    emailVerified: Boolean(user.emailVerified),
    hasAvatar: Boolean(user.avatar && user.avatar !== "/default-avatar.svg"),
    hasBio: Boolean(user.bio && user.bio.trim().length > 0),
    postsCount,
  };

  const inCooldown =
    latestRequest?.status === "rejected" &&
    latestRequest?.cooldownUntil &&
    new Date(latestRequest.cooldownUntil) > new Date();

  return {
    verification: user.verification || { isVerified: false, badgeType: "none" },
    latestRequest: latestRequest || null,
    eligibility,
    inCooldown: Boolean(inCooldown),
    nextEligibleAt: inCooldown ? latestRequest.cooldownUntil : null,
  };
};

const applyForVerification = async ({ userId, payload }) => {
  const active = await VerificationRequest.findOne({
    userId,
    status: { $in: ["pending", "under_review"] },
  }).lean();
  if (active) {
    const err = new Error("You already have an active verification request");
    err.statusCode = 409;
    throw err;
  }

  const latestRejected = await VerificationRequest.findOne({
    userId,
    status: "rejected",
  })
    .sort({ createdAt: -1 })
    .lean();
  if (
    latestRejected?.cooldownUntil &&
    new Date(latestRejected.cooldownUntil) > new Date()
  ) {
    const err = new Error(
      `Verification re-application is in cooldown until ${new Date(
        latestRejected.cooldownUntil
      ).toISOString()}`
    );
    err.statusCode = 429;
    throw err;
  }

  const links = Array.isArray(payload.notabilityLinks)
    ? payload.notabilityLinks.slice(0, 5).map((l) => {
        if (!/^https:\/\//i.test(String(l.url || "").trim())) {
          const err = new Error("Notability links must use https://");
          err.statusCode = 400;
          throw err;
        }
        return {
          url: String(l.url).trim(),
          description: String(l.description || "").trim().slice(0, 200),
        };
      })
    : [];

  const doc = await VerificationRequest.create({
    userId,
    requestedBadgeType: payload.requestedBadgeType,
    legalFullName: stripSpoofChars(payload.legalFullName),
    knownAs: stripSpoofChars(payload.knownAs || ""),
    category: String(payload.category).trim(),
    country: String(payload.country).trim(),
    documentType: payload.documentType,
    documentFrontUrl: String(payload.documentFrontUrl).trim(),
    documentBackUrl: String(payload.documentBackUrl || "").trim(),
    selfieWithIdUrl: String(payload.selfieWithIdUrl || "").trim(),
    notabilityLinks: links,
    status: "pending",
    submittedAt: new Date(),
  });

  return doc;
};

const withdrawVerification = async ({ userId, requestId }) => {
  const doc = await VerificationRequest.findById(requestId);
  if (!doc) {
    const err = new Error("Verification request not found");
    err.statusCode = 404;
    throw err;
  }
  if (doc.userId.toString() !== userId.toString()) {
    const err = new Error("Not authorized to withdraw this request");
    err.statusCode = 403;
    throw err;
  }
  if (doc.status !== "pending") {
    const err = new Error("Only pending requests can be withdrawn");
    err.statusCode = 400;
    throw err;
  }
  doc.status = "withdrawn";
  await doc.save();
  return doc;
};

const adminListRequests = async ({
  status = "pending",
  cursor = null,
  limit = 20,
}) => {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const query = {};
  if (status && status !== "all") query.status = status;
  if (cursor && mongoose.Types.ObjectId.isValid(cursor)) {
    query._id = { $lt: new mongoose.Types.ObjectId(cursor) };
  }

  const items = await VerificationRequest.find(query)
    .sort({ _id: -1 })
    .limit(safeLimit + 1)
    .populate(
      "userId",
      "username fullName avatar emailVerified followersCount accountType createdAt verification"
    )
    .lean();

  const hasMore = items.length > safeLimit;
  const sliced = hasMore ? items.slice(0, safeLimit) : items;
  const nextCursor =
    hasMore && sliced.length > 0 ? sliced[sliced.length - 1]._id.toString() : null;

  return { items: sliced, nextCursor };
};

const adminReviewRequest = async ({
  adminId,
  requestId,
  action,
  badgeType,
  reviewNotes = "",
  rejectionReason = "",
  cooldownDays = 30,
}) => {
  const doc = await VerificationRequest.findById(requestId);
  if (!doc) {
    const err = new Error("Verification request not found");
    err.statusCode = 404;
    throw err;
  }
  if (!["pending", "under_review"].includes(doc.status)) {
    const err = new Error("Verification request has already been reviewed");
    err.statusCode = 409;
    throw err;
  }

  doc.reviewerAdminId = adminId;
  doc.reviewNotes = String(reviewNotes || "").trim().slice(0, 1000);
  doc.reviewedAt = new Date();

  if (action === "approve") {
    const finalBadgeType = badgeType || doc.requestedBadgeType || "creator";
    doc.status = "approved";
    await doc.save();

    const updatedUser = await User.findByIdAndUpdate(
      doc.userId,
      {
        $set: {
          "verification.isVerified": true,
          "verification.badgeType": finalBadgeType,
          "verification.verifiedAt": new Date(),
          "verification.verifiedByAdminId": adminId,
          "verification.revokedAt": null,
          "verification.revocationReason": null,
        },
      },
      { returnDocument: "after" }
    )
      .select("verification accountType")
      .lean();

    await AdminActionLog.create({
      adminId,
      action: "APPROVE_VERIFICATION",
      targetType: "User",
      targetId: doc.userId,
      details: { requestId: doc._id, badgeType: finalBadgeType },
    }).catch(() => {});

    const notif = await notificationService.createNotification({
      recipientId: doc.userId,
      actorId: adminId,
      type: "VERIFICATION_APPROVED",
      entityId: doc._id,
      meta: { badgeType: finalBadgeType },
    });

    emitUserEvent(doc.userId, "user:verification_updated", {
      verification: updatedUser?.verification,
    });
    if (notif) emitUserEvent(doc.userId, "notification:new", notif);

    return { request: doc, verification: updatedUser?.verification };
  }

  if (action === "reject") {
    if (!rejectionReason || !String(rejectionReason).trim()) {
      const err = new Error("rejectionReason is required when rejecting");
      err.statusCode = 400;
      throw err;
    }
    doc.status = "rejected";
    doc.rejectionReason = String(rejectionReason).trim().slice(0, 500);
    doc.cooldownUntil = new Date(
      Date.now() + Math.max(1, Number(cooldownDays) || 30) * 86400000
    );
    await doc.save();

    await AdminActionLog.create({
      adminId,
      action: "REJECT_VERIFICATION",
      targetType: "User",
      targetId: doc.userId,
      details: {
        requestId: doc._id,
        rejectionReason: doc.rejectionReason,
        cooldownUntil: doc.cooldownUntil,
      },
    }).catch(() => {});

    const notif = await notificationService.createNotification({
      recipientId: doc.userId,
      actorId: adminId,
      type: "VERIFICATION_REJECTED",
      entityId: doc._id,
      meta: {
        rejectionReason: doc.rejectionReason,
        cooldownUntil: doc.cooldownUntil,
      },
    });
    if (notif) emitUserEvent(doc.userId, "notification:new", notif);

    return { request: doc };
  }

  const err = new Error("Invalid review action");
  err.statusCode = 400;
  throw err;
};

const adminRevokeVerification = async ({
  adminId,
  targetUserId,
  revocationReason,
}) => {
  if (!revocationReason || !String(revocationReason).trim()) {
    const err = new Error("revocationReason is required");
    err.statusCode = 400;
    throw err;
  }

  const reason = String(revocationReason).trim().slice(0, 500);
  const updatedUser = await User.findByIdAndUpdate(
    targetUserId,
    {
      $set: {
        "verification.isVerified": false,
        "verification.badgeType": "none",
        "verification.revokedAt": new Date(),
        "verification.revocationReason": reason,
      },
    },
    { returnDocument: "after" }
  )
    .select("verification")
    .lean();

  if (!updatedUser) {
    const err = new Error("User not found");
    err.statusCode = 404;
    throw err;
  }

  await AdminActionLog.create({
    adminId,
    action: "REVOKE_VERIFICATION",
    targetType: "User",
    targetId: targetUserId,
    details: { revocationReason: reason },
  }).catch(() => {});

  const notif = await notificationService.createNotification({
    recipientId: targetUserId,
    actorId: adminId,
    type: "VERIFICATION_REVOKED",
    entityId: targetUserId,
    meta: { revocationReason: reason },
  });

  emitUserEvent(targetUserId, "user:verification_updated", {
    verification: updatedUser.verification,
  });
  if (notif) emitUserEvent(targetUserId, "notification:new", notif);

  return { verification: updatedUser.verification };
};

module.exports = {
  stripSpoofChars,
  getVerificationStatus,
  applyForVerification,
  withdrawVerification,
  adminListRequests,
  adminReviewRequest,
  adminRevokeVerification,
};
