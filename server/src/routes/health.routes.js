const express = require("express");
const mongoose = require("mongoose");
const redis = require("../config/redis");

const router = express.Router();

router.get("/live", (req, res) => {
  res.status(200).json({
    success: true,
    status: "alive",
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

const checkReadiness = async (req, res) => {
  let redisStatus = "disconnected";
  try {
    await redis.ping();
    redisStatus = "connected";
  } catch {
    redisStatus = "disconnected";
  }

  let mongoStatus = "disconnected";
  if (mongoose.connection.readyState === 1) {
    try {
      await mongoose.connection.db.admin().ping();
      mongoStatus = "connected";
    } catch {
      mongoStatus = "disconnected";
    }
  }

  const healthy = mongoStatus === "connected" && redisStatus === "connected";

  res.status(healthy ? 200 : 503).json({
    success: healthy,
    services: {
      api: "running",
      mongodb: mongoStatus,
      redis: redisStatus,
    },
    timestamp: new Date().toISOString(),
  });
};

router.get("/ready", checkReadiness);
router.get("/", checkReadiness);

module.exports = router;
