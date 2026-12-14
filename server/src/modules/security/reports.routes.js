const express = require("express");
const router = express.Router();
const controller = require("./security.controller");
const { authenticate } = require("../../middleware/auth.middleware");
const rateLimit = require("../../middleware/rateLimit.middleware");

router.use(authenticate);

router.post("/", rateLimit("content-report", 20, 3600), controller.submitReport);
router.get("/me", controller.getMyReports);

module.exports = router;
