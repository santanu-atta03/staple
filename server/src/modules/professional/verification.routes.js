const express = require("express");
const router = express.Router();
const controller = require("./professional.controller");
const { authenticate } = require("../../middleware/auth.middleware");
const rateLimit = require("../../middleware/rateLimit.middleware");

router.get("/status", authenticate, controller.getVerificationStatus);
router.post(
  "/apply",
  authenticate,
  rateLimit("verif-apply", 10, 3600),
  controller.applyForVerification
);
router.delete("/withdraw/:requestId", authenticate, controller.withdrawVerification);

module.exports = router;
