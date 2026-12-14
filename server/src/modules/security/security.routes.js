const express = require("express");
const router = express.Router();
const controller = require("./security.controller");
const { authenticate } = require("../../middleware/auth.middleware");
const rateLimit = require("../../middleware/rateLimit.middleware");

// Public 2FA login challenge (rate limited)
router.post(
  "/2fa/challenge",
  rateLimit("2fa-challenge", 10, 300),
  controller.challenge2FA
);

// Authenticated security endpoints
router.use(authenticate);

router.get("/2fa/status", controller.get2FAStatus);
router.post("/2fa/setup", controller.setup2FA);
router.post("/2fa/verify-setup", controller.verifySetup2FA);
router.post("/2fa/regenerate-backup-codes", controller.regenerateBackupCodes);
router.post("/2fa/disable", controller.disable2FA);

router.get("/sessions", controller.listSessions);
router.delete("/sessions/:sessionId", controller.revokeSession);
router.delete("/sessions", controller.revokeAllOtherSessions);

router.get("/audit-logs", controller.getAuditLogs);
router.get("/hidden-words", controller.getHiddenWords);
router.put("/hidden-words", controller.updateHiddenWords);

module.exports = router;
