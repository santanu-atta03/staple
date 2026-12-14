require("./queues/social.queue");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");

const store = require("./config/store");
const homeRoutes = require("./routes/home.routes");
const authRoutes = require("./modules/auth/auth.routes");
const authMeRoutes = require("./modules/auth/auth.me.routes");
const healthRoutes = require("./routes/health.routes");
const userRoutes = require("./modules/users/user.routes");
const postRoutes = require("./modules/posts/post.routes");
const followRoutes = require("./modules/follows/follow.routes");
const likeRoutes = require("./modules/likes/like.routes");
const commentRoutes = require("./modules/comments/comment.routes");
const feedRoutes = require("./modules/feed/feed.routes");
const notificationRoutes = require("./modules/notifications/notification.routes");
const uploadRoutes = require("./routes/upload.routes");
const exploreRoutes = require("./routes/explore.routes");
const messageRoutes = require("./routes/message.routes");
const settingsRoutes = require("./routes/settings.routes");
const storyRoutes = require("./modules/stories/story.routes");
const engagementRoutes = require("./modules/engagement/engagement.routes");
const taggingRoutes = require("./modules/tagging/tagging.routes");
const professionalRoutes = require("./modules/professional/professional.routes");
const verificationRoutes = require("./modules/professional/verification.routes");
const securityRoutes = require("./modules/security/security.routes");
const reportsRoutes = require("./modules/security/reports.routes");

const errorMiddleware = require("./middleware/error.middleware");

const crypto = require("crypto");
const app = express();

// Request correlation ID for tracing & structured logs
app.use((req, res, next) => {
  const reqId = req.headers["x-request-id"] || crypto.randomUUID();
  req.requestId = String(reqId);
  res.setHeader("X-Request-Id", req.requestId);
  next();
});

const allowedOrigins = (process.env.CORS_ORIGIN || process.env.FRONTEND_URL || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || process.env.NODE_ENV !== "production" || allowedOrigins.length === 0) {
        return cb(null, true);
      }
      if (allowedOrigins.includes(origin)) return cb(null, true);
      return cb(new Error("Origin not allowed by CORS"));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Strip MongoDB operator injection keys ($gt, $ne, $where, etc.) from req.body & req.query
const stripOperators = (obj) => {
  if (!obj || typeof obj !== "object") return;
  if (Array.isArray(obj)) {
    for (const item of obj) stripOperators(item);
    return;
  }
  for (const key of Object.keys(obj)) {
    if (key.startsWith("$") || key.includes(".")) {
      delete obj[key];
    } else {
      stripOperators(obj[key]);
    }
  }
};
app.use((req, res, next) => {
  stripOperators(req.body);
  stripOperators(req.query);
  next();
});

// Static uploads serving with browser/CDN cache headers
const path = require("path");
app.use(
  "/uploads",
  express.static(path.join(__dirname, "../../client/public/uploads"), {
    maxAge: "7d",
    etag: true,
  })
);

// Root Health
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Staple Social Platform API is running",
  });
});

// Modular Routes supported on /health, /api/v1 and /api
app.use(["/health", "/api/v1/health", "/api/health"], healthRoutes);
app.use(["/api/v1/auth", "/api/auth"], authRoutes);
app.use(["/api/v1/users", "/api/users"], authMeRoutes);
app.use(["/api/v1/users", "/api/users"], userRoutes);
app.use(["/api/v1/posts", "/api/posts"], postRoutes);
app.use(["/api/v1/follows", "/api/follows"], followRoutes);
app.use(["/api/v1/likes", "/api/likes"], likeRoutes);
app.use(["/api/v1/comments", "/api/comments"], commentRoutes);
app.use(["/api/v1/feed", "/api/feed"], feedRoutes);
app.use(["/api/v1/notifications", "/api/notifications"], notificationRoutes);
app.use(["/api/v1/uploads", "/api/uploads"], uploadRoutes);
app.use(["/api/v1/explore", "/api/explore"], exploreRoutes);
app.use(["/api/v1/messages", "/api/messages"], messageRoutes);
app.use(["/api/v1/settings", "/api/settings"], settingsRoutes);
app.use(["/api/v1/stories", "/api/stories"], storyRoutes);
app.use(["/api/v1/engagement", "/api/engagement"], engagementRoutes);
app.use(["/api/v1/professional", "/api/professional"], professionalRoutes);
app.use(["/api/v1/verification", "/api/verification"], verificationRoutes);
app.use(["/api/v1/security", "/api/security"], securityRoutes);
app.use(["/api/v1/reports", "/api/reports"], reportsRoutes);
app.use(["/api/v1", "/api"], taggingRoutes);

// Mount the root-scoped legacy routes last so they cannot shadow module APIs.
// Admin routes (auth separate)
const adminRoutes = require('./routes/admin.routes');
app.use(['/api/v1/admin', '/api/admin'], adminRoutes);

// Mount the root-scoped legacy routes last so they cannot shadow module APIs.

app.use(["/api/v1", "/api"], homeRoutes);

// Global Error Handler
app.use(errorMiddleware);

module.exports = app;
