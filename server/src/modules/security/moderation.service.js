const mongoose = require("mongoose");
const User = require("../users/user.model");
const Post = require("../posts/post.model");
const Comment = require("../comments/comment.model");
const Session = require("../auth/session.model");
const ContentReport = require("./content-report.model");
const BlockedDomainOrPattern = require("./blocked-domain-pattern.model");
const SecurityAuditLog = require("./security-audit-log.model");
const AdminActionLog = require("../admin/adminActionLog.model");
const antiSpamService = require("./anti-spam.service");
const notificationDispatcher = require("../notifications/notification-dispatcher.service");

const captureEvidence = async (targetType, targetId) => {
  if (targetType === "Post" || targetType === "Reel") {
    const post = await Post.findById(targetId)
      .select("authorId content media")
      .lean();
    if (!post) return null;
    return {
      targetOwnerId: post.authorId,
      evidenceSnapshot: {
        textPreview: String(post.content || "").slice(0, 500),
        mediaUrls: (post.media || []).map((m) => m.url).filter(Boolean),
        capturedAt: new Date(),
      },
    };
  }
  if (targetType === "Comment") {
    const comment = await Comment.findById(targetId)
      .select("userId content")
      .lean();
    if (!comment) return null;
    return {
      targetOwnerId: comment.userId,
      evidenceSnapshot: {
        textPreview: String(comment.content || "").slice(0, 500),
        mediaUrls: [],
        capturedAt: new Date(),
      },
    };
  }
  if (targetType === "User") {
    const user = await User.findById(targetId)
      .select("_id username bio avatar")
      .lean();
    if (!user) return null;
    return {
      targetOwnerId: user._id,
      evidenceSnapshot: {
        textPreview: `@${user.username}: ${user.bio || ""}`.slice(0, 500),
        mediaUrls: user.avatar ? [user.avatar] : [],
        capturedAt: new Date(),
      },
    };
  }
  if (targetType === "Story") {
    const Story = require("../stories/story.model");
    const story = await Story.findById(targetId).select("authorId slides").lean();
    if (!story) return null;
    return {
      targetOwnerId: story.authorId,
      evidenceSnapshot: {
        textPreview: story.slides?.[0]?.caption || "",
        mediaUrls: (story.slides || []).map((s) => s.mediaUrl).filter(Boolean),
        capturedAt: new Date(),
      },
    };
  }
  if (targetType === "Message") {
    const Message = require("../messages/message.model");
    const msg = await Message.findById(targetId).select("senderId text").lean();
    if (!msg) return null;
    return {
      targetOwnerId: msg.senderId,
      evidenceSnapshot: {
        textPreview: String(msg.text || "").slice(0, 500),
        mediaUrls: [],
        capturedAt: new Date(),
      },
    };
  }
  return null;
};

const submitReport = async ({
  reporterId,
  targetType,
  targetId,
  reason,
  details = "",
}) => {
  const captured = await captureEvidence(targetType, targetId);
  if (!captured) {
    const err = new Error("Reported target not found");
    err.statusCode = 404;
    throw err;
  }

  if (captured.targetOwnerId.toString() === reporterId.toString()) {
    const err = new Error("You cannot report your own content");
    err.statusCode = 400;
    throw err;
  }

  const existing = await ContentReport.findOne({
    reporterId,
    targetType,
    targetId,
  }).lean();
  if (existing) {
    const err = new Error("You have already reported this item");
    err.statusCode = 409;
    throw err;
  }

  const priorCount = await ContentReport.countDocuments({
    targetType,
    targetId,
  });

  let priority = "medium";
  if (
    ["scam_or_phishing", "violence_or_dangerous"].includes(reason) ||
    priorCount >= 2
  ) {
    priority = priorCount >= 4 ? "critical" : "high";
  } else if (reason === "other") {
    priority = "low";
  }

  const report = await ContentReport.create({
    reporterId,
    targetType,
    targetId,
    targetOwnerId: captured.targetOwnerId,
    reason,
    details: String(details || "").trim().slice(0, 1000),
    evidenceSnapshot: captured.evidenceSnapshot,
    priority,
  });

  return report;
};

const getMyReports = async (reporterId) => {
  return ContentReport.find({ reporterId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
};

const adminListReports = async ({
  status = "pending",
  priority = "",
  targetType = "",
  cursor = null,
  limit = 20,
}) => {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const query = {};
  if (status && status !== "all") query.status = status;
  if (priority) query.priority = priority;
  if (targetType) query.targetType = targetType;
  if (cursor && mongoose.Types.ObjectId.isValid(cursor)) {
    query._id = { $lt: new mongoose.Types.ObjectId(cursor) };
  }

  const items = await ContentReport.find(query)
    .sort({ _id: -1 })
    .limit(safeLimit + 1)
    .populate("reporterId", "username fullName avatar")
    .populate("targetOwnerId", "username fullName avatar accountStatus")
    .lean();

  const hasMore = items.length > safeLimit;
  const sliced = hasMore ? items.slice(0, safeLimit) : items;
  const nextCursor =
    hasMore && sliced.length > 0 ? sliced[sliced.length - 1]._id.toString() : null;

  return { items: sliced, nextCursor };
};

const adminResolveReport = async ({
  adminId,
  reportId,
  status,
  action = "none",
  notes = "",
}) => {
  const report = await ContentReport.findById(reportId);
  if (!report) {
    const err = new Error("Report not found");
    err.statusCode = 404;
    throw err;
  }

  report.status = status;
  report.assignedAdminId = adminId;
  report.resolution = {
    action,
    notes: String(notes || "").trim().slice(0, 500),
    resolvedAt: new Date(),
  };
  await report.save();

  if (status === "action_taken") {
    if (action === "content_removed") {
      if (report.targetType === "Post" || report.targetType === "Reel") {
        await Post.findByIdAndUpdate(report.targetId, {
          $set: { isDeleted: true },
        });
      } else if (report.targetType === "Comment") {
        await Comment.findByIdAndUpdate(report.targetId, {
          $set: { isDeleted: true, content: "[Removed by moderation]" },
        });
      }
    }

    const ownerUpdate = {
      $inc: { "accountStatus.strikeCount": 1, "accountStatus.trustScore": -15 },
    };
    if (action === "temp_restriction_24h") {
      ownerUpdate.$set = {
        "accountStatus.state": "restricted",
        "accountStatus.reason": notes || "Temporary 24h restriction",
        "accountStatus.restrictedUntil": new Date(Date.now() + 24 * 3600000),
      };
    } else if (action === "temp_restriction_7d") {
      ownerUpdate.$set = {
        "accountStatus.state": "restricted",
        "accountStatus.reason": notes || "Temporary 7d restriction",
        "accountStatus.restrictedUntil": new Date(Date.now() + 7 * 86400000),
      };
    } else if (action === "account_suspended" || action === "account_banned") {
      ownerUpdate.$set = {
        "accountStatus.state":
          action === "account_banned" ? "banned" : "suspended",
        "accountStatus.reason": notes || "Policy violation",
        isSuspended: true,
      };
      await Session.updateMany(
        { userId: report.targetOwnerId, revokedAt: null },
        { $set: { revokedAt: new Date(), revokedReason: action } }
      );
    }

    await User.findByIdAndUpdate(report.targetOwnerId, ownerUpdate);

    await SecurityAuditLog.create({
      userId: report.targetOwnerId,
      actorId: adminId,
      eventType:
        action === "account_suspended" || action === "account_banned"
          ? "account_suspended"
          : "account_restricted",
      metadata: { reportId: report._id, action, notes },
    }).catch(() => {});

    await notificationDispatcher
      .dispatchNotification({
        recipientId: report.targetOwnerId,
        actorId: adminId,
        type: "system",
        previewText: `Moderation action taken on your account (${action.replace(/_/g, " ")}).`,
        deepLink: "/settings/security",
        priority: "critical",
      })
      .catch(() => {});
  }

  await AdminActionLog.create({
    adminId,
    action: "RESOLVE_MODERATION_REPORT",
    targetType: report.targetType,
    targetId: report.targetId,
    details: { reportId: report._id, status, action, notes },
  }).catch(() => {});

  return report;
};

const listBlocklist = async () => {
  return BlockedDomainOrPattern.find().sort({ createdAt: -1 }).lean();
};

const addBlocklistEntry = async ({
  adminId,
  type,
  value,
  severity = "block",
  reason = "",
}) => {
  const doc = await BlockedDomainOrPattern.findOneAndUpdate(
    { value: String(value).toLowerCase().trim() },
    {
      $set: {
        type,
        severity,
        reason,
        addedByAdminId: adminId,
        isActive: true,
      },
    },
    { upsert: true, returnDocument: "after" }
  );
  antiSpamService.invalidateBlocklistCache();
  return doc;
};

const removeBlocklistEntry = async (id) => {
  await BlockedDomainOrPattern.deleteOne({ _id: id });
  antiSpamService.invalidateBlocklistCache();
  return { deleted: true };
};

module.exports = {
  submitReport,
  getMyReports,
  adminListReports,
  adminResolveReport,
  listBlocklist,
  addBlocklistEntry,
  removeBlocklistEntry,
};
