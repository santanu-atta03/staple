const { z } = require("zod");
const notifService = require("./notification.service");
const webPushService = require("./web-push.service");

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z
    .object({
      p256dh: z.string().optional(),
      auth: z.string().optional(),
    })
    .optional(),
  fcmToken: z.string().optional(),
  deviceId: z.string().max(120).optional(),
  platform: z.enum(["web", "android", "ios", "desktop"]).optional(),
  browser: z.string().max(80).optional(),
});

// ─── List notifications ───────────────────────────────────────────────────────
const listNotifications = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?._id;
    const tab = req.query.tab || "all";
    const filter = req.query.filter || null;
    const before = req.query.before || null;
    const cursor = req.query.cursor || null;
    const limit = Math.min(parseInt(req.query.limit) || 20, 50);

    const result = await notifService.listNotifications(userId, {
      tab,
      filter,
      before,
      cursor,
      limit,
    });
    res.json({ success: true, tab: filter || tab, ...result });
  } catch (err) {
    next(err);
  }
};

// ─── Unread badge count ───────────────────────────────────────────────────────
const unreadCount = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?._id;
    const counts = await notifService.getUnreadAndUnseenCounts(userId);
    res.json({ success: true, ...counts });
  } catch (err) {
    next(err);
  }
};

const markSeen = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?._id;
    const counts = await notifService.markAllSeen(userId);
    res.json({ success: true, ...counts });
  } catch (err) {
    next(err);
  }
};

// ─── Mark all read ────────────────────────────────────────────────────────────
const readAll = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?._id;
    await notifService.markAllAsRead(userId);
    res.json({ success: true, message: "All notifications marked as read" });
  } catch (err) {
    next(err);
  }
};

// ─── Mark single read ─────────────────────────────────────────────────────────
const markSingleRead = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user?.id || req.user?._id;
    const doc = await notifService.markNotificationRead(id, userId);
    if (!doc) return res.status(404).json({ success: false, message: "Notification not found" });
    res.json({ success: true, notification: doc });
  } catch (err) {
    next(err);
  }
};

// ─── Delete single notification ───────────────────────────────────────────────
const deleteNotification = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user?.id || req.user?._id;
    const doc = await notifService.deleteNotification(id, userId);
    if (!doc) return res.status(404).json({ success: false, message: "Notification not found" });
    res.json({ success: true, message: "Notification deleted" });
  } catch (err) {
    next(err);
  }
};

// ─── Clear ALL notifications ──────────────────────────────────────────────────
const clearAll = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?._id;
    await notifService.clearAllNotifications(userId);
    res.json({ success: true, message: "All notifications cleared" });
  } catch (err) {
    next(err);
  }
};

// ─── Respond to a follow request via notification ─────────────────────────────
// POST /notifications/:id/follow-request/:action  (action = accept | reject)
const respondFollowRequest = async (req, res, next) => {
  try {
    const { id, action } = req.params;
    const userId = req.user?.id || req.user?._id;

    if (!["accept", "reject"].includes(action)) {
      return res.status(400).json({ success: false, message: "Invalid action. Use accept or reject." });
    }

    const result = await notifService.respondFollowRequest(id, userId, action);

    // Emit socket events for live UI update
    try {
      const { getIO } = require("../../config/socket");
      const io = getIO();
      if (io && result.action === "accept") {
        const targetId = userId.toString();
        const requesterId = result.requesterId || id; // notifService returns requesterId
        const unread = await notifService.getUnreadCount(userId);
        io.to(`user:${targetId}`).emit("notification:new", { unreadCount: unread });
        io.to(`user:${requesterId}`).emit("follow:updated", {
          followersCount: result.counts?.recipientFollowers,
          followingCount: result.counts?.requesterFollowing,
        });
      }
    } catch {}

    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

// ─── Right sidebar data ───────────────────────────────────────────────────────
const getSidebar = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?._id;
    const data = await notifService.getSidebarData(userId);
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
};

// ─── Notification Preferences ─────────────────────────────────────────────────
const getPrefs = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?._id;
    const prefs = await notifService.getNotifPrefs(userId);
    res.json({ success: true, prefs });
  } catch (err) {
    next(err);
  }
};

const updatePrefs = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?._id;
    const prefs = await notifService.updateNotifPrefs(userId, req.body);
    res.json({ success: true, prefs });
  } catch (err) {
    next(err);
  }
};

const getVapidPublicKey = (req, res) => {
  res.json({ success: true, publicKey: webPushService.getVapidPublicKey() });
};

const subscribePush = async (req, res, next) => {
  try {
    const parsed = subscribeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: parsed.error.issues?.[0]?.message || "Invalid push subscription",
      });
    }
    const userId = req.user?.id || req.user?._id;
    const subscription = await notifService.subscribePush({
      userId,
      ...parsed.data,
      userAgent: req.headers["user-agent"] || "",
    });
    res.status(201).json({ success: true, subscription });
  } catch (err) {
    next(err);
  }
};

const unsubscribePush = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?._id;
    const { endpoint, deviceId } = req.body || req.query || {};
    const result = await notifService.unsubscribePush({ userId, endpoint, deviceId });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

const listPushDevices = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?._id;
    const devices = await notifService.listPushDevices(userId);
    res.json({ success: true, devices });
  } catch (err) {
    next(err);
  }
};

const sendTestPush = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?._id;
    const result = await notifService.sendTestPush(userId);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

const getPreferences = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?._id;
    const preferences = await notifService.getPreferences(userId);
    res.json({ success: true, preferences });
  } catch (err) {
    next(err);
  }
};

const updatePreferences = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?._id;
    const preferences = await notifService.updatePreferences(userId, req.body);
    res.json({ success: true, preferences });
  } catch (err) {
    next(err);
  }
};

const unsubscribeEmail = async (req, res, next) => {
  try {
    const token = req.query.token || req.body?.token;
    const category = req.query.category || req.body?.category || "all";
    const result = await notifService.unsubscribeByToken({ token, category });
    res.json({
      success: true,
      message: "You have been unsubscribed from these email notifications.",
      ...result,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  listNotifications,
  unreadCount,
  markSeen,
  readAll,
  markSingleRead,
  deleteNotification,
  clearAll,
  respondFollowRequest,
  getSidebar,
  getPrefs,
  updatePrefs,
  getVapidPublicKey,
  subscribePush,
  unsubscribePush,
  listPushDevices,
  sendTestPush,
  getPreferences,
  updatePreferences,
  unsubscribeEmail,
};
