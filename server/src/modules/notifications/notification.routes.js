const router = require("express").Router();
const c = require("./notification.controller");
const { authenticate } = require("../../middleware/auth.middleware");
const rateLimit = require("../../middleware/rateLimit.middleware");

// ─── Public RFC-8058 One-Click Email Unsubscribe & VAPID Key ─────────────────
router.get("/unsubscribe", c.unsubscribeEmail);
router.post("/unsubscribe", c.unsubscribeEmail);
router.get("/push/vapid-public-key", c.getVapidPublicKey);

// All routes below require strict authentication
router.use(authenticate);

// ─── Main notification feed ───────────────────────────────────────────────────
router.get("/", c.listNotifications);
router.get("/unread-count", c.unreadCount);
router.patch("/mark-seen", c.markSeen);
router.patch("/read-all", c.readAll);
router.delete("/", c.clearAll);

// ─── Notification preferences (legacy + Phase 28 matrix) ──────────────────────
router.get("/prefs", c.getPrefs);
router.patch("/prefs", c.updatePrefs);
router.get("/preferences", c.getPreferences);
router.patch("/preferences", c.updatePreferences);

// ─── Web Push Subscriptions ───────────────────────────────────────────────────
router.get("/push/devices", c.listPushDevices);
router.post(
  "/push/subscribe",
  rateLimit("push-sub", 20, 60),
  c.subscribePush
);
router.delete("/push/unsubscribe", c.unsubscribePush);
router.post("/push/test", rateLimit("push-test", 5, 60), c.sendTestPush);

// ─── Right sidebar ────────────────────────────────────────────────────────────
router.get("/sidebar", c.getSidebar);

// ─── Single notification actions ──────────────────────────────────────────────
router.patch("/:id/read", c.markSingleRead);
router.delete("/:id", c.deleteNotification);

// ─── Follow request response ──────────────────────────────────────────────────
router.post("/:id/follow-request/:action", c.respondFollowRequest);

module.exports = router;
