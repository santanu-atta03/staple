const notifService = require("./notification.service");

// ─── List notifications ───────────────────────────────────────────────────────
const listNotifications = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?._id;
    const tab = req.query.tab || "all";
    const before = req.query.before || null;
    const limit = Math.min(parseInt(req.query.limit) || 20, 50);

    const result = await notifService.listNotifications(userId, { tab, before, limit });
    res.json({ success: true, tab, ...result });
  } catch (err) {
    next(err);
  }
};

// ─── Unread badge count ───────────────────────────────────────────────────────
const unreadCount = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?._id;
    const count = await notifService.getUnreadCount(userId);
    res.json({ success: true, unreadCount: count });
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

module.exports = {
  listNotifications,
  unreadCount,
  readAll,
  markSingleRead,
  deleteNotification,
  clearAll,
  respondFollowRequest,
  getSidebar,
  getPrefs,
  updatePrefs,
};
