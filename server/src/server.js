const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const http = require("http");
const app = require("./app");
const connectDB = require("./config/database");
const { validateEnv } = require("./config/env");
const { initSocket, getIO } = require("./config/socket");
const redis = require("./config/redis");
const mongoose = require("mongoose");

const PORT = process.env.PORT || 5055;

const startServer = async () => {
  try {
    validateEnv();

    // Create HTTP server
    const httpServer = http.createServer(app);

    // Initialize Socket.IO
    initSocket(httpServer);

    // Start server immediately so frontend proxy never encounters ECONNREFUSED
    httpServer.listen(PORT, () => {
      console.log(`Staple server running on port ${PORT}`);
    });

    // Connect to database asynchronously in the background
    connectDB().catch((err) => {
      console.warn("MongoDB connection background notice:", err.message);
    });

    // Attempt Redis connection
    redis.ping().catch(() => {
      console.warn("Redis ping bypassed, running with in-memory cache.");
    });

    // Graceful shutdown
    const shutdown = async () => {
      console.log("Shutting down server...");
      const forceTimer = setTimeout(() => process.exit(1), 10000);
      forceTimer.unref();
      try {
        const io = getIO();
        if (io) io.close();
      } catch {}
      httpServer.close(async () => {
        try {
          await redis.quit().catch(() => {});
          await mongoose.disconnect().catch(() => {});
          console.log("Server shut down successfully.");
          process.exit(0);
        } catch (error) {
          process.exit(1);
        }
      });
    };

    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  } catch (error) {
    console.error("Server startup fatal error:", error);
    process.exit(1);
  }
};

startServer();
