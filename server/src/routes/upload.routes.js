const router = require("express").Router();
const fs = require("fs");
const path = require("path");
const upload = require("../middleware/upload.middleware");
const cloudinary = require("../config/cloudinary");
const redis = require("../config/redis");
const authenticate = require("../middleware/auth.middleware");
const Post = require("../modules/posts/post.model");
const Story = require("../modules/stories/story.model");
const User = require("../modules/users/user.model");
const Message = require("../modules/messages/message.model");

// Helper to check if real Cloudinary credentials are provided
const isCloudinaryConfigured = () => {
  const name = process.env.CLOUDINARY_CLOUD_NAME;
  const key = process.env.CLOUDINARY_API_KEY;
  const secret = process.env.CLOUDINARY_API_SECRET;
  return (
    name &&
    name !== "your_cloud_name" &&
    key &&
    key !== "your_api_key" &&
    secret &&
    secret !== "your_api_secret"
  );
};

// Cloudinary Stream Upload
const uploadBufferToCloudinary = (buffer, folder) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder, resource_type: "auto" },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      }
    );
    stream.end(buffer);
  });

// Save locally as reliable fallback
const saveBufferLocally = (file, userId) => {
  const uploadDir = path.join(__dirname, "../../../client/public/uploads", userId);
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }

  const ext =
    path.extname(file.originalname) ||
    (file.mimetype.startsWith("video/")
      ? ".mp4"
      : file.mimetype.startsWith("audio/")
      ? ".webm"
      : ".jpg");
  const fileName = `upload_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${ext}`;
  const filePath = path.join(uploadDir, fileName);

  fs.writeFileSync(filePath, file.buffer);

  return {
    url: `/uploads/${userId}/${fileName}`,
    publicId: fileName,
    type: file.mimetype.startsWith("video/")
      ? "video"
      : file.mimetype.startsWith("audio/")
      ? "audio"
      : "image",
    size: file.size || file.buffer.length,
    mimeType: file.mimetype,
  };
};

// Upload multiple files or single file (supports idempotency key)
router.post(
  "/",
  authenticate,
  upload.array("files", 10),
  async (req, res, next) => {
    try {
      const idempotencyKey = req.headers["x-idempotency-key"] || req.body?.clientUploadId;
      if (idempotencyKey) {
        const cacheKey = `upload:idem:${req.user.id}:${String(idempotencyKey).slice(0, 80)}`;
        const cached = await redis.get(cacheKey).catch(() => null);
        if (cached) {
          return res.status(200).json({ success: true, media: JSON.parse(cached), deduplicated: true });
        }
      }

      if (!req.files || !req.files.length) {
        return res.status(400).json({ success: false, message: "No files uploaded" });
      }

      const media = [];

      for (const file of req.files) {
        if (typeof upload.hasValidMagicBytes === "function" && !upload.hasValidMagicBytes(file.buffer, file.mimetype)) {
          return res.status(400).json({
            success: false,
            message: `Invalid file content for ${file.originalname || file.mimetype}`,
          });
        }
        if (isCloudinaryConfigured()) {
          try {
            const result = await uploadBufferToCloudinary(
              file.buffer,
              `staple_uploads/${req.user.id}`
            );
            media.push({
              url: result.secure_url,
              publicId: result.public_id,
              type: result.resource_type === "video" ? "video" : "image",
              width: result.width,
              height: result.height,
              format: result.format,
              size: result.bytes || file.size,
            });
            continue;
          } catch (cloudErr) {
            console.warn("Cloudinary upload failed, falling back to local storage:", cloudErr.message);
          }
        }

        // Fallback or default local save
        const localResult = saveBufferLocally(file, req.user.id);
        media.push(localResult);
      }

      if (idempotencyKey && media.length) {
        const cacheKey = `upload:idem:${req.user.id}:${String(idempotencyKey).slice(0, 80)}`;
        await redis.set(cacheKey, JSON.stringify(media), "EX", 300).catch(() => {});
      }

      res.status(201).json({ success: true, media });
    } catch (err) {
      console.error("Upload error:", err);
      res.status(500).json({ success: false, message: err.message || "Failed to upload file" });
    }
  }
);

// GET /api/v1/uploads/library -> Authenticated user's personal Media Library with usage references
router.get("/library", authenticate, async (req, res) => {
  try {
    const userId = String(req.user.id);
    const filter = String(req.query.filter || "all");

    const [posts, stories, userDoc, messages] = await Promise.all([
      Post.find({ authorId: userId, isDeleted: { $ne: true } })
        .select("_id media createdAt")
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      Story.find({ authorId: userId })
        .select("_id slides createdAt")
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      User.findById(userId).select("avatar cover").lean(),
      Message.find({ senderId: userId, isDeleted: { $ne: true }, mediaUrl: { $ne: null } })
        .select("_id mediaUrl type createdAt")
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
    ]);

    const byUrl = new Map();
    const registerRef = (url, type, source, createdAt) => {
      if (!url || typeof url !== "string" || url.startsWith("/default-")) return;
      const existing = byUrl.get(url) || {
        url,
        publicId: path.basename(url.split("?")[0]),
        type: type || "image",
        sources: new Set(),
        referenceCount: 0,
        createdAt: createdAt || new Date(),
      };
      existing.sources.add(source);
      existing.referenceCount += 1;
      byUrl.set(url, existing);
    };

    posts.forEach((p) => (p.media || []).forEach((m) => registerRef(m.url, m.type, "post", p.createdAt)));
    stories.forEach((s) => (s.slides || []).forEach((sl) => registerRef(sl.mediaUrl, sl.mediaType, "story", s.createdAt)));
    if (userDoc?.avatar) registerRef(userDoc.avatar, "image", "profile");
    if (userDoc?.cover) registerRef(userDoc.cover, "image", "profile");
    messages.forEach((m) => registerRef(m.mediaUrl, m.type, "message", m.createdAt));

    // Also inspect local user upload directory for unused uploads
    const userDir = path.join(__dirname, "../../../client/public/uploads", userId);
    if (fs.existsSync(userDir)) {
      for (const fileName of fs.readdirSync(userDir)) {
        const localUrl = `/uploads/${userId}/${fileName}`;
        if (!byUrl.has(localUrl)) {
          const stat = fs.statSync(path.join(userDir, fileName));
          const isVideo = /\.(mp4|webm|mov)$/i.test(fileName);
          byUrl.set(localUrl, {
            url: localUrl,
            publicId: fileName,
            type: isVideo ? "video" : "image",
            sources: new Set(["unused"]),
            referenceCount: 0,
            size: stat.size,
            createdAt: stat.birthtime || stat.mtime,
          });
        }
      }
    }

    let items = Array.from(byUrl.values()).map((item) => ({
      url: item.url,
      publicId: item.publicId,
      type: item.type,
      sources: Array.from(item.sources),
      referenceCount: item.referenceCount,
      size: item.size || null,
      createdAt: item.createdAt,
    }));

    if (filter !== "all") {
      items = items.filter((item) => item.sources.includes(filter));
    }
    items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return res.json({ success: true, count: items.length, items });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || "Failed to load media library" });
  }
});

// DELETE /api/v1/uploads/library/:publicId -> Reference-aware safe deletion
router.delete("/library/:publicId", authenticate, async (req, res) => {
  try {
    const userId = String(req.user.id);
    const safeName = path.basename(String(req.params.publicId || ""));
    if (!safeName || safeName === "." || safeName === "..") {
      return res.status(400).json({ success: false, message: "Invalid media identifier" });
    }

    const localUrl = `/uploads/${userId}/${safeName}`;
    const escapedUrl = localUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const escapedId = safeName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const matchPattern = `${escapedUrl}|${escapedId}`;

    // Check active references across Posts, Stories, Users, and Messages
    const [postRef, storyRef, userRef, msgRef] = await Promise.all([
      Post.exists({ isDeleted: { $ne: true }, "media.url": { $regex: matchPattern } }),
      Story.exists({ "slides.mediaUrl": { $regex: matchPattern } }),
      User.exists({ $or: [{ avatar: { $regex: matchPattern } }, { cover: { $regex: matchPattern } }] }),
      Message.exists({ isDeleted: { $ne: true }, mediaUrl: { $regex: matchPattern } }),
    ]);

    const references = [];
    if (postRef) references.push("post");
    if (storyRef) references.push("story");
    if (userRef) references.push("profile");
    if (msgRef) references.push("message");

    if (references.length > 0) {
      return res.status(409).json({
        success: false,
        message: "Cannot delete media that is still referenced by active content",
        references,
      });
    }

    const userDir = path.resolve(path.join(__dirname, "../../../client/public/uploads", userId));
    const targetPath = path.resolve(path.join(userDir, safeName));
    if (!targetPath.startsWith(userDir + path.sep)) {
      return res.status(403).json({ success: false, message: "Forbidden media path" });
    }

    let deleted = false;
    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
      deleted = true;
    }

    return res.json({ success: true, deleted, publicId: safeName });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || "Failed to delete media" });
  }
});

module.exports = router;
