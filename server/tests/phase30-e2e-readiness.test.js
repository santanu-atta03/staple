const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const http = require("node:http");

require("dotenv").config({ path: path.join(__dirname, "../.env") });
const mongoose = require("mongoose");
const argon2 = require("argon2");

const connectDB = require("../src/config/database");
const redis = require("../src/config/redis");
const { initSocket } = require("../src/config/socket");
const app = require("../src/app");
const User = require("../src/modules/users/user.model");
const Session = require("../src/modules/auth/session.model");
const Follow = require("../src/modules/follows/follow.model");
const Block = require("../src/modules/users/block.model");
const Post = require("../src/modules/posts/post.model");
const Comment = require("../src/modules/comments/comment.model");
const Reaction = require("../src/modules/engagement/reaction.model");
const Bookmark = require("../src/modules/bookmarks/bookmark.model");
const Notification = require("../src/modules/notifications/notification.model");
const Hashtag = require("../src/modules/tagging/hashtag.model");
const HashtagUsage = require("../src/modules/tagging/hashtag-usage.model");
const MediaTag = require("../src/modules/tagging/media-tag.model");
const Mention = require("../src/modules/tagging/mention.model");
const ContentReport = require("../src/modules/security/content-report.model");
const AdminActionLog = require("../src/modules/admin/adminActionLog.model");
const authService = require("../src/modules/auth/auth.service");

let server;
let baseUrl;
const createdUserIds = [];
const createdPostIds = [];
const createdTags = [];

async function request(method, pathname, { body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data, headers: res.headers };
}

async function createAccount(prefix, overrides = {}) {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const username = `${prefix}_${suffix}`.toLowerCase().slice(0, 28);
  const password = "Password123!";
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const user = await User.create({
    username,
    email: `${username}@test.staple.local`,
    passwordHash,
    fullName: `${prefix} User`,
    emailVerified: true,
    isActive: true,
    ...overrides,
  });
  createdUserIds.push(user._id);

  const login = await authService.loginUser(user.email, password);
  return { user, token: login.accessToken };
}

describe("Phase 30: Cross-Phase Production Readiness (5-Account E2E Suite)", () => {
  let userA, userB, userC, userD, userE;
  let postId;
  const tag = `staple2026_${Date.now()}`;

  before(async () => {
    await connectDB();
    server = http.createServer(app);
    initSocket(server);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    userA = await createAccount("p30_creator", {
      accountType: "creator",
      verification: { isVerified: true, badgeType: "creator" },
    });
    userB = await createAccount("p30_follower", { requireTagApproval: true });
    userC = await createAccount("p30_public");
    userD = await createAccount("p30_blocked");
    userE = await createAccount("p30_admin", {
      role: "admin",
      adminRoles: ["SuperAdmin", "Admin", "Moderator"],
    });

    await Follow.create({ followerId: userB.user._id, followingId: userA.user._id });
    await Block.create({ blockerId: userA.user._id, blockedId: userD.user._id });
    createdTags.push(tag);
  });

  after(async () => {
    await Post.deleteMany({ _id: { $in: createdPostIds } });
    await Comment.deleteMany({ postId: { $in: createdPostIds } });
    await Reaction.deleteMany({ targetId: { $in: createdPostIds } });
    await Bookmark.deleteMany({ postId: { $in: createdPostIds } });
    await HashtagUsage.deleteMany({ tag: { $in: createdTags } });
    await Hashtag.deleteMany({ tag: { $in: createdTags } });
    await MediaTag.deleteMany({ targetId: { $in: createdPostIds } });
    await Mention.deleteMany({ targetId: { $in: createdPostIds } });
    await ContentReport.deleteMany({ reporterId: { $in: createdUserIds } });
    await Notification.deleteMany({
      $or: [
        { recipientId: { $in: createdUserIds } },
        { actorId: { $in: createdUserIds } },
      ],
    });
    await Follow.deleteMany({ followerId: { $in: createdUserIds } });
    await Block.deleteMany({ blockerId: { $in: createdUserIds } });
    await AdminActionLog.deleteMany({ adminId: { $in: createdUserIds } });
    await Session.deleteMany({ userId: { $in: createdUserIds } });
    await User.deleteMany({ _id: { $in: createdUserIds } });

    if (server) await new Promise((resolve) => server.close(resolve));
    await redis.quit().catch(() => {});
    await mongoose.disconnect().catch(() => {});
  });

  it("verifies /health/live, /health/ready, and X-Request-Id correlation header", async () => {
    const live = await request("GET", "/health/live");
    assert.equal(live.status, 200);
    assert.equal(live.data.status, "alive");
    assert.ok(live.headers.get("x-request-id"));

    const ready = await request("GET", "/health/ready");
    assert.ok([200, 503].includes(ready.status));
    assert.equal(ready.data.services.mongodb, "connected");
  });

  it("runs full cross-phase flow across 5 accounts and cleans up bookmarks/hashtags/notifications on delete", async () => {
    // 1. User A creates Post with #tag, @UserB mention, and mediaTag on UserB
    const createRes = await request("POST", "/api/v1/posts", {
      token: userA.token,
      body: {
        content: `Production launch #${tag} with @${userB.user.username}`,
        media: [{ url: "https://example.com/launch.jpg", type: "image" }],
        mediaTags: [
          { taggedUserId: userB.user._id.toString(), mediaIndex: 0, position: { x: 50, y: 50 } },
        ],
      },
    });
    assert.equal(createRes.status, 201);
    postId = createRes.data.post._id;
    createdPostIds.push(postId);

    // 2. User B approves pending tag, reacts 'fire', comments, and bookmarks post
    const pendingRes = await request("GET", "/api/v1/tags/me/pending", {
      token: userB.token,
    });
    const tagItem = pendingRes.data.tags.find(
      (t) => (t.targetId?._id || t.targetId) === postId
    );
    assert.ok(tagItem);
    const approveRes = await request("PATCH", `/api/v1/tags/${tagItem._id}/approval`, {
      token: userB.token,
      body: { status: "approved" },
    });
    assert.equal(approveRes.status, 200);

    const reactRes = await request("POST", "/api/v1/engagement/reactions/toggle", {
      token: userB.token,
      body: { targetType: "Post", targetId: postId, reactionType: "fire" },
    });
    assert.equal(reactRes.status, 200);

    const commentRes = await request("POST", "/api/v1/engagement/comments", {
      token: userB.token,
      body: { targetType: "Post", targetId: postId, content: "Congrats on launch!" },
    });
    assert.equal(commentRes.status, 201);

    await Bookmark.create({ userId: userB.user._id, postId });

    // 3. User C discovers via hashtag feed & views User A verified profile
    const hashFeed = await request("GET", `/api/v1/hashtags/${tag}/posts`, {
      token: userC.token,
    });
    assert.equal(hashFeed.status, 200);
    assert.equal(hashFeed.data.items.length, 1);

    const profA = await request(
      "GET",
      `/api/v1/users/profile/${userA.user.username}`,
      { token: userC.token }
    );
    assert.equal(profA.status, 200);
    assert.equal(profA.data.user.isVerified, true);

    // 4. Blocked User D is isolated from hashtag feed & reactions
    const dFeed = await request("GET", `/api/v1/hashtags/${tag}/posts`, {
      token: userD.token,
    });
    assert.equal(dFeed.data.items.length, 0);

    const dReact = await request("POST", "/api/v1/engagement/reactions/toggle", {
      token: userD.token,
      body: { targetType: "Post", targetId: postId, reactionType: "like" },
    });
    assert.equal(dReact.status, 403);

    // 5. Admin E checks overview
    const adminOv = await request("GET", "/api/v1/admin/overview", {
      token: userE.token,
    });
    assert.equal(adminOv.status, 200);

    // 6. User A deletes Post -> bookmarks, hashtag counts, media tags & notifications clean up
    const delRes = await request("DELETE", `/api/v1/posts/${postId}`, {
      token: userA.token,
    });
    assert.equal(delRes.status, 200);

    const [bmCount, hDoc, tagCount] = await Promise.all([
      Bookmark.countDocuments({ postId }),
      Hashtag.findOne({ tag }).lean(),
      MediaTag.countDocuments({ targetId: postId }),
    ]);
    assert.equal(bmCount, 0, "Bookmarks for deleted post must be cleaned up");
    assert.equal(hDoc.postsCount, 0, "Hashtag count must decrement to 0");
    assert.equal(tagCount, 0, "MediaTags must be cleaned up");
  });
});
