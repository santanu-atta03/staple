const redis = require("../../config/redis");
const Notification = require("./notification.model");
const NotificationPreference = require("./notification-preference.model");
const NotificationDeliveryLog = require("./notification-delivery-log.model");
const Block = require("../users/block.model");
const Restrict = require("../users/restrict.model");
const User = require("../users/user.model");
const webPushService = require("./web-push.service");
const emailService = require("./email.service");
const { getIO } = require("../../config/socket");

const AGGREGATION_WINDOW_MS = 6 * 60 * 60 * 1000;

const TYPE_TO_CATEGORY = {
  LIKE: "likesAndReactions",
  like: "likesAndReactions",
  reaction: "likesAndReactions",
  COMMENT_LIKE: "likesAndReactions",
  COMMENT: "commentsAndReplies",
  comment: "commentsAndReplies",
  REPLY: "commentsAndReplies",
  reply: "commentsAndReplies",
  MENTION: "mentionsAndTags",
  mention: "mentionsAndTags",
  TAG_REQUEST: "mentionsAndTags",
  tag_request: "mentionsAndTags",
  TAGGED_IN_POST: "mentionsAndTags",
  tagged: "mentionsAndTags",
  TAG_APPROVED: "mentionsAndTags",
  FOLLOW: "followsAndRequests",
  follow: "followsAndRequests",
  FOLLOW_REQUEST: "followsAndRequests",
  follow_request: "followsAndRequests",
  FOLLOW_ACCEPT: "followsAndRequests",
  MESSAGE: "directMessages",
  dm_message: "directMessages",
  STORY_REACTION: "liveAndStories",
  STORY_REPLY: "liveAndStories",
  story_reply: "liveAndStories",
  live_started: "liveAndStories",
  subscription_new: "monetizationAndEarnings",
  tip_received: "monetizationAndEarnings",
  payout_status: "monetizationAndEarnings",
  CREATOR_MILESTONE: "monetizationAndEarnings",
  VERIFICATION_APPROVED: "accountAndSecurity",
  VERIFICATION_REJECTED: "accountAndSecurity",
  VERIFICATION_REVOKED: "accountAndSecurity",
  verification_status: "accountAndSecurity",
  security_alert: "accountAndSecurity",
  system: "accountAndSecurity",
};

const mapTypeToCategory = (type) =>
  TYPE_TO_CATEGORY[type] || "accountAndSecurity";

const getOrCreatePreference = async (userId) => {
  let pref = await NotificationPreference.findOne({ userId });
  if (!pref) {
    pref = await NotificationPreference.create({ userId });
  }
  return pref;
};

const isWithinQuietHours = (quietHours, now = new Date()) => {
  if (!quietHours?.enabled) return false;
  const start = Number(quietHours.startHour ?? 22);
  const end = Number(quietHours.endHour ?? 7);
  const tz = quietHours.timezone || "UTC";

  let currentHour = now.getUTCHours();
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour: "numeric",
      hour12: false,
    }).formatToParts(now);
    const hrPart = parts.find((p) => p.type === "hour");
    if (hrPart) currentHour = Number(hrPart.value) % 24;
  } catch {
    currentHour = now.getUTCHours();
  }

  if (start === end) return true;
  if (start < end) {
    return currentHour >= start && currentHour < end;
  }
  return currentHour >= start || currentHour < end;
};

const emitSocket = (userId, event, payload) => {
  try {
    const io = getIO();
    if (io) io.to(`user:${userId}`).emit(event, payload);
  } catch {
    // ignore if socket not initialized
  }
};

const buildNotificationTitle = (type, actorName = "Someone", actorsCount = 1) => {
  const others = actorsCount > 1 ? ` and ${actorsCount - 1} others` : "";
  const t = String(type).toLowerCase();
  if (t === "like" || t === "reaction") return `${actorName}${others} liked your post`;
  if (t === "comment") return `${actorName}${others} commented on your post`;
  if (t === "reply") return `${actorName}${others} replied to your comment`;
  if (t === "mention") return `${actorName} mentioned you`;
  if (t === "tag_request") return `${actorName} wants to tag you`;
  if (t === "tagged" || t === "tagged_in_post") return `${actorName} tagged you in a post`;
  if (t === "follow") return `${actorName} started following you`;
  if (t === "follow_request") return `${actorName} requested to follow you`;
  if (t === "dm_message" || t === "message") return `New message from ${actorName}`;
  if (t === "security_alert") return "Account Security Alert";
  return "New Staple notification";
};

const dispatchNotification = async ({
  recipientId,
  actorId,
  type,
  groupKey = null,
  targetType = null,
  targetId = null,
  entityId = null,
  commentId = null,
  conversationId = null,
  previewText = "",
  previewThumbnailUrl = "",
  deepLink = "/notifications",
  priority = "normal",
  meta = {},
  idempotencyKey = null,
  now = new Date(),
  syncChannels = false,
}) => {
  if (!recipientId || !actorId) return null;
  if (recipientId.toString() === actorId.toString() && priority !== "critical") {
    return null;
  }

  // Bidirectional Block & Restrict checks
  if (priority !== "critical") {
    const [blocked, restricted] = await Promise.all([
      Block.exists({
        $or: [
          { blockerId: recipientId, blockedId: actorId },
          { blockerId: actorId, blockedId: recipientId },
        ],
      }).catch(() => false),
      Restrict.exists({
        restricterId: recipientId,
        restrictedId: actorId,
      }).catch(() => false),
    ]);
    if (blocked || restricted) return null;
  }

  // Cooldown anti-flood for toggleable actions (likes/reactions)
  if (groupKey && priority !== "critical") {
    const cdKey = `notif:cd:${recipientId}:${actorId}:${groupKey}`;
    try {
      const recent = await redis.get(cdKey);
      if (recent) return null;
      await redis.set(cdKey, "1", "EX", 15);
    } catch {
      // ignore redis failure
    }
  }

  const pref = await getOrCreatePreference(recipientId);
  const category = mapTypeToCategory(type);
  const catPrefs = pref.channels?.[category] || {
    inApp: true,
    push: true,
    email: false,
  };
  const isCritical = priority === "critical";

  if (!catPrefs.inApp && !isCritical) {
    return null;
  }

  // Smart Grouping / Aggregation
  let doc = null;
  let isAggregated = false;
  if (groupKey) {
    const windowStart = new Date(now.getTime() - AGGREGATION_WINDOW_MS);
    const existing = await Notification.findOne({
      recipientId,
      groupKey,
      isRead: false,
      updatedAt: { $gte: windowStart },
    });

    if (existing) {
      const actorStr = actorId.toString();
      const alreadyIncluded = (existing.actorIds || []).some(
        (id) => id.toString() === actorStr
      );
      const nextActorIds = alreadyIncluded
        ? existing.actorIds
        : [...(existing.actorIds || []), actorId].slice(-10);

      existing.actorIds = nextActorIds;
      existing.latestActorId = actorId;
      existing.actorId = actorId;
      if (!alreadyIncluded) {
        existing.actorsCount = (existing.actorsCount || 1) + 1;
      }
      if (previewText) existing.previewText = String(previewText).slice(0, 200);
      existing.isSeen = false;
      await existing.save();
      doc = existing;
      isAggregated = true;
    }
  }

  if (!doc) {
    doc = await Notification.create({
      recipientId,
      actorId,
      actorIds: [actorId],
      latestActorId: actorId,
      actorsCount: 1,
      type,
      groupKey,
      targetType,
      targetId: targetId || entityId,
      entityId: entityId || targetId,
      commentId,
      conversationId,
      previewText: String(previewText || "").slice(0, 200),
      previewThumbnailUrl: previewThumbnailUrl || "",
      deepLink: deepLink || "/notifications",
      priority,
      meta,
      channelsDispatched: { inApp: true, push: false, email: false },
    });
  }

  await redis.del(`notif:unread:${recipientId.toString()}`).catch(() => {});

  emitSocket(
    recipientId.toString(),
    isAggregated ? "notification:updated" : "notification:new",
    doc
  );

  // Channel delivery evaluation (Push & Email)
  const runExternalChannels = async () => {
    const [recipient, actor] = await Promise.all([
      User.findById(recipientId)
        .select("email username fullName notificationChannels")
        .lean(),
      User.findById(actorId).select("username fullName").lean(),
    ]);
    if (!recipient) return;

    const actorName = actor?.fullName || actor?.username || "Someone";
    const hidePreview = Boolean(
      recipient.notificationChannels?.hidePreviewContent
    );
    const title = buildNotificationTitle(type, actorName, doc.actorsCount);
    const body = hidePreview
      ? "Open Staple to view your new notification."
      : doc.previewText || title;

    const isPaused =
      pref.globalPauseUntil && new Date(pref.globalPauseUntil) > now;
    const inQuiet = isWithinQuietHours(pref.quietHours, now);
    const suppressedByQuiet =
      (isPaused || inQuiet) &&
      !(isCritical && pref.quietHours?.allowCriticalSecurity !== false);

    // Push
    if (catPrefs.push || isCritical) {
      if (suppressedByQuiet) {
        await NotificationDeliveryLog.create({
          notificationId: doc._id,
          userId: recipientId,
          channel: "push",
          templateOrEvent: type,
          status: "suppressed_quiet_hours",
        }).catch(() => {});
      } else {
        const pushRes = await webPushService.sendPushToUser({
          userId: recipientId,
          notificationId: doc._id,
          title,
          body,
          image: hidePreview ? "" : doc.previewThumbnailUrl,
          tag: groupKey || `notif-${doc._id}`,
          data: { url: doc.deepLink },
          idempotencyKey: idempotencyKey
            ? `${idempotencyKey}:push`
            : undefined,
          templateOrEvent: type,
        });
        if (pushRes.sent > 0) {
          await Notification.findByIdAndUpdate(doc._id, {
            $set: { "channelsDispatched.push": true },
          }).catch(() => {});
        }
      }
    }

    // Email
    if ((catPrefs.email || isCritical) && recipient.email) {
      if (suppressedByQuiet) {
        await NotificationDeliveryLog.create({
          notificationId: doc._id,
          userId: recipientId,
          channel: "email",
          templateOrEvent: type,
          status: "suppressed_quiet_hours",
        }).catch(() => {});
      } else {
        const emailRes = await emailService.sendTransactionalEmail({
          userId: recipientId,
          to: recipient.email,
          templateName: isCritical ? "password_reset_security" : "generic_notification",
          subject: title,
          data: { title, body, deepLink: doc.deepLink },
          category,
          unsubscribeToken: pref.unsubscribeToken,
          idempotencyKey: idempotencyKey
            ? `${idempotencyKey}:email`
            : undefined,
          notificationId: doc._id,
        });
        if (emailRes.status === "sent") {
          await Notification.findByIdAndUpdate(doc._id, {
            $set: { "channelsDispatched.email": true },
          }).catch(() => {});
        }
      }
    }
  };

  if (syncChannels) {
    await runExternalChannels();
  } else {
    setImmediate(() => {
      runExternalChannels().catch(() => {});
    });
  }

  return doc;
};

module.exports = {
  TYPE_TO_CATEGORY,
  mapTypeToCategory,
  getOrCreatePreference,
  isWithinQuietHours,
  dispatchNotification,
};
