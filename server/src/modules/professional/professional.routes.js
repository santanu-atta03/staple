const express = require("express");
const router = express.Router();
const controller = require("./professional.controller");
const {
  authenticate,
  optionalAuthenticate,
} = require("../../middleware/auth.middleware");
const rateLimit = require("../../middleware/rateLimit.middleware");

router.get("/categories", controller.getCategories);
router.post("/switch-account", authenticate, controller.switchAccount);
router.patch("/profile", authenticate, controller.updateProfessionalProfile);

router.post(
  "/telemetry/:creatorId",
  optionalAuthenticate,
  rateLimit("pro-telemetry", 120, 60),
  controller.recordTelemetry
);

router.get("/analytics/overview", authenticate, controller.getAnalyticsOverview);
router.get("/analytics/timeseries", authenticate, controller.getAnalyticsTimeseries);
router.get("/analytics/top-content", authenticate, controller.getTopContent);
router.get("/analytics/audience", authenticate, controller.getAudienceInsights);

module.exports = router;
