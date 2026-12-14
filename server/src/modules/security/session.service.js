const Session = require("../auth/session.model");
const User = require("../users/user.model");
const SecurityAuditLog = require("./security-audit-log.model");
const notificationDispatcher = require("../notifications/notification-dispatcher.service");
const { getIO } = require("../../config/socket");

const parseDeviceInfo = (userAgent = "") => {
  const ua = String(userAgent || "");
  let deviceType = "desktop";
  if (/mobile|iphone|android(?!.*tablet)/i.test(ua)) deviceType = "mobile";
  else if (/ipad|tablet/i.test(ua)) deviceType = "tablet";
  else if (!ua || ua === "Unknown device") deviceType = "unknown";

  let os = "Unknown";
  if (/windows/i.test(ua)) os = "Windows";
  else if (/mac os x|macintosh/i.test(ua)) os = "macOS";
  else if (/android/i.test(ua)) os = "Android";
  else if (/iphone|ipad|ios/i.test(ua)) os = "iOS";
  else if (/linux/i.test(ua)) os = "Linux";

  let browser = "Unknown";
  if (/edg\//i.test(ua)) browser = "Edge";
  else if (/chrome|crios/i.test(ua)) browser = "Chrome";
  else if (/firefox|fxios/i.test(ua)) browser = "Firefox";
  else if (/safari/i.test(ua)) browser = "Safari";

  return {
    deviceType,
    os,
    browser,
    userAgent: ua.slice(0, 300),
  };
};

const disconnectSessionSockets = (userId, sessionId) => {
  try {
    const io = getIO();
    if (!io) return;
    const sockets = io.sockets.sockets;
    for (const [, sock] of sockets) {
      if (
        String(sock.userId) === String(userId) &&
        (!sessionId || String(sock.sessionId) === String(sessionId))
      ) {
        sock.emit("session:revoked", { sessionId });
        sock.disconnect(true);
      }
    }
  } catch {
    // ignore if socket not initialized
  }
};

const listActiveSessions = async (userId, currentSessionId = null) => {
  const sessions = await Session.find({
    userId,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  })
    .sort({ lastActiveAt: -1 })
    .lean();

  const curStr = currentSessionId ? currentSessionId.toString() : null;
  return sessions.map((s) => ({
    sessionId: s._id.toString(),
    deviceInfo: s.deviceInfo || parseDeviceInfo(s.userAgent),
    ipAddress: s.ipAddress || "",
    approxLocation: s.approxLocation || { city: "", country: "" },
    lastActiveAt: s.lastActiveAt,
    createdAt: s.createdAt,
    isCurrent: curStr === s._id.toString(),
  }));
};

const revokeSession = async ({
  userId,
  sessionId,
  reason = "user_revoked",
  ipAddress = "",
  userAgent = "",
}) => {
  const doc = await Session.findOneAndUpdate(
    { _id: sessionId, userId, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: reason } },
    { returnDocument: "after" }
  );
  if (!doc) {
    const err = new Error("Session not found");
    err.statusCode = 404;
    throw err;
  }

  disconnectSessionSockets(userId, sessionId);

  await SecurityAuditLog.create({
    userId,
    eventType: "session_revoked",
    ipAddress,
    userAgent,
    metadata: { revokedSessionId: sessionId.toString(), reason },
  });

  return { revoked: true, sessionId: sessionId.toString() };
};

const revokeAllOtherSessions = async ({
  userId,
  currentSessionId,
  reason = "user_revoked_all_others",
  ipAddress = "",
  userAgent = "",
}) => {
  const filter = { userId, revokedAt: null };
  if (currentSessionId) filter._id = { $ne: currentSessionId };

  const toRevoke = await Session.find(filter).select("_id").lean();
  const res = await Session.updateMany(filter, {
    $set: { revokedAt: new Date(), revokedReason: reason },
  });

  for (const s of toRevoke) {
    disconnectSessionSockets(userId, s._id.toString());
  }

  await SecurityAuditLog.create({
    userId,
    eventType: "sessions_revoked_all",
    ipAddress,
    userAgent,
    metadata: { count: res.modifiedCount || 0 },
  });

  return { revokedCount: res.modifiedCount || 0 };
};

const recordLoginAudit = async ({ userId, meta = {} }) => {
  const ua = String(meta.userAgent || "Unknown device");
  const ip = String(meta.ipAddress || "");

  const priorKnown = await Session.exists({
    userId,
    userAgent: ua,
    createdAt: { $lt: new Date(Date.now() - 5000) },
  });

  const eventType = priorKnown ? "login_success" : "login_new_device";
  await SecurityAuditLog.create({
    userId,
    eventType,
    ipAddress: ip,
    userAgent: ua,
  }).catch(() => {});

  if (!priorKnown) {
    const dev = parseDeviceInfo(ua);
    await notificationDispatcher
      .dispatchNotification({
        recipientId: userId,
        actorId: userId,
        type: "security_alert",
        previewText: `New login from ${dev.browser} on ${dev.os}.`,
        deepLink: "/settings/security",
        priority: "critical",
      })
      .catch(() => {});
  }
};

const getAuditLogs = async ({ userId, cursor = null, limit = 20 }) => {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const query = { userId };
  if (cursor) {
    const pivot = new Date(cursor);
    if (!isNaN(pivot)) query.createdAt = { $lt: pivot };
  }

  const items = await SecurityAuditLog.find(query)
    .sort({ createdAt: -1 })
    .limit(safeLimit + 1)
    .lean();

  const hasMore = items.length > safeLimit;
  if (hasMore) items.pop();

  return {
    items,
    nextCursor:
      hasMore && items.length
        ? items[items.length - 1].createdAt.toISOString()
        : null,
  };
};

const getHiddenWords = async (userId) => {
  const user = await User.findById(userId).select("hiddenWords").lean();
  return user?.hiddenWords || [];
};

const updateHiddenWords = async (userId, words = []) => {
  const cleaned = Array.from(
    new Set(
      (Array.isArray(words) ? words : [])
        .map((w) => String(w || "").trim().toLowerCase())
        .filter((w) => w.length > 0 && w.length <= 60)
    )
  ).slice(0, 100);

  const user = await User.findByIdAndUpdate(
    userId,
    { $set: { hiddenWords: cleaned } },
    { returnDocument: "after" }
  )
    .select("hiddenWords")
    .lean();
  return user?.hiddenWords || [];
};

module.exports = {
  parseDeviceInfo,
  listActiveSessions,
  revokeSession,
  revokeAllOtherSessions,
  recordLoginAudit,
  getAuditLogs,
  getHiddenWords,
  updateHiddenWords,
};
