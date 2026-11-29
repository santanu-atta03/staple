const router = require("express").Router();
const c = require("./notification.controller");
const authenticate = require("../../middleware/auth.middleware");

// All notification routes require authentication
router.use(authenticate.optionalAuthenticate || authenticate);

// ─── Main notification feed ───────────────────────────────────────────────────
router.get("/", c.listNotifications);
router.get("/unread-count", c.unreadCount);
router.patch("/read-all", c.readAll);
router.delete("/", c.clearAll);

// ─── Notification preferences ─────────────────────────────────────────────────
router.get("/prefs", c.getPrefs);
router.patch("/prefs", c.updatePrefs);

// ─── Right sidebar ────────────────────────────────────────────────────────────
router.get("/sidebar", c.getSidebar);

// ─── Single notification actions ──────────────────────────────────────────────
router.patch("/:id/read", c.markSingleRead);
router.delete("/:id", c.deleteNotification);

// ─── Follow request response ──────────────────────────────────────────────────
// action = accept | reject
router.post("/:id/follow-request/:action", c.respondFollowRequest);

module.exports = router;
