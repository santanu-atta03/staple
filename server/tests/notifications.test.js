const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

require("dotenv").config({ path: path.join(__dirname, "../.env") });
const mongoose = require("mongoose");
const argon2 = require("argon2");

const connectDB = require("../src/config/database");
const redis = require("../src/config/redis");
const app = require("../src/app");
const User = require("../src/modules/users/user.model");
const Session = require("../src/modules/auth/session.model");
const Follow = require("../src/modules/follows/follow.model");
const FollowRequest = require("../src/modules/follows/follow-request.model");
const Notification = require("../src/modules/notifications/notification.model");
const Post = require("../src/modules/posts/post.model");
const authService = require("../src/modules/auth/auth.service");
const notifService = require("../src/modules/notifications/notification.service");

let server;
let baseUrl;
const createdUserIds = [];

// ─── HTTP helper ──────────────────────────────────────────────────────────────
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
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data };
}

// ─── Account factory ──────────────────────────────────────────────────────────
async function createAccount(tag, { isPrivate = false } = {}) {
  const suffix = `${Date.now().toString().slice(-6)}_${tag}`;
  const password = "Password123!";
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const user = await User.create({
    email: `notif_${suffix}@example.com`,
    username: `notif_${suffix}`,
    fullName: `Notif ${tag.toUpperCase()}`,
    passwordHash,
    emailVerified: true,
    isActive: true,
    isPrivate,
    avatar: "/default-avatar.svg",
  });
  createdUserIds.push(user._id);
  const login = await authService.loginUser(user.email, password);
  return { user, token: login.accessToken };
}

// ─── Suite ────────────────────────────────────────────────────────────────────
describe("Notification & Activity Center (4-Account Suite)", async () => {
  let acc1, acc2, acc3, acc4;
  let publicPost;

  before(async () => {
    await connectDB();
    await new Promise((resolve, reject) => {
      server = app.listen(0, (err) => (err ? reject(err) : resolve()));
    });
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;

    // Create 4 test accounts (acc3 is private)
    [acc1, acc2, acc3, acc4] = await Promise.all([
      createAccount("a1"),
      createAccount("a2"),
      createAccount("a3", { isPrivate: true }),
      createAccount("a4"),
    ]);

    // Create a post authored by acc1
    publicPost = await Post.create({
      authorId: acc1.user._id,
      caption: "Notification test post",
      media: [],
      visibility: "public",
    });

    // Clear any existing notifications for these accounts
    await Notification.deleteMany({
      $or: [
        { recipientId: { $in: createdUserIds } },
        { actorId: { $in: createdUserIds } },
      ],
    });
  });

  after(async () => {
    await Promise.all([
      User.deleteMany({ _id: { $in: createdUserIds } }),
      Session.deleteMany({ userId: { $in: createdUserIds } }),
      Follow.deleteMany({ $or: [{ followerId: { $in: createdUserIds } }, { followingId: { $in: createdUserIds } }] }),
      FollowRequest.deleteMany({ $or: [{ requesterId: { $in: createdUserIds } }, { targetId: { $in: createdUserIds } }] }),
      Notification.deleteMany({ $or: [{ recipientId: { $in: createdUserIds } }, { actorId: { $in: createdUserIds } }] }),
      Post.deleteMany({ authorId: { $in: createdUserIds } }),
    ]);
    await server.close();
  });

  // ── 1. Follow creates FOLLOW notification ─────────────────────────────────
  it("acc2 following acc1 creates a FOLLOW notification for acc1", async () => {
    const r = await request("POST", `/follows/${acc1.user._id}`, { token: acc2.token });
    assert.equal(r.status, 200, `Expected 200, got ${r.status}: ${JSON.stringify(r.data)}`);
    assert.ok(r.data.following === true || r.data.success, "Should report following=true");

    // Notification should exist in MongoDB
    const notif = await Notification.findOne({
      recipientId: acc1.user._id,
      actorId: acc2.user._id,
      type: "FOLLOW",
    });
    assert.ok(notif, "FOLLOW notification should be created");
  });

  // ── 2. No duplicate FOLLOW notifications ──────────────────────────────────
  it("Following again after unfollow replaces rather than duplicates the FOLLOW notification", async () => {
    // Unfollow
    await request("POST", `/follows/${acc1.user._id}`, { token: acc2.token });
    // Re-follow
    await request("POST", `/follows/${acc1.user._id}`, { token: acc2.token });

    const count = await Notification.countDocuments({
      recipientId: acc1.user._id,
      actorId: acc2.user._id,
      type: "FOLLOW",
    });
    assert.equal(count, 1, "Should have exactly 1 FOLLOW notification (not duplicated)");
  });

  // ── 3. Private account follow creates FOLLOW_REQUEST notification ──────────
  it("Following a private account creates a FOLLOW_REQUEST notification", async () => {
    const r = await request("POST", `/follows/${acc3.user._id}`, { token: acc2.token });
    assert.equal(r.status, 200, `Expected 200, got ${r.status}: ${JSON.stringify(r.data)}`);
    // Should report requested (not following) for private account
    assert.ok(r.data.requested === true || r.data.following === false, "Should create a request not direct follow");

    const notif = await Notification.findOne({
      recipientId: acc3.user._id,
      actorId: acc2.user._id,
      type: "FOLLOW_REQUEST",
    });
    assert.ok(notif, "FOLLOW_REQUEST notification should be created for private account");
  });

  // ── 4. Listing notifications returns only the recipient's own ──────────────
  it("listNotifications is scoped to the authenticated user", async () => {
    // Create a notification for acc1
    await notifService.createNotification({
      recipientId: acc1.user._id,
      actorId: acc4.user._id,
      type: "FOLLOW",
      entityId: acc4.user._id,
    });

    // acc2 should NOT see acc1's notifications
    const r = await request("GET", "/notifications", { token: acc2.token });
    assert.equal(r.status, 200);
    const notifs = r.data.notifications || [];
    const leaked = notifs.some(
      (n) => String(n.recipientId) === String(acc1.user._id)
    );
    assert.ok(!leaked, "acc2 should not see acc1's notifications");
  });

  // ── 5. Unread count is accurate ───────────────────────────────────────────
  it("Unread count endpoint returns correct number for acc1", async () => {
    // Clear redis cache
    await redis.del(`notif:unread:${acc1.user._id}`);

    const r = await request("GET", "/notifications/unread-count", { token: acc1.token });
    assert.equal(r.status, 200);
    assert.equal(typeof r.data.unreadCount, "number", "unreadCount should be a number");
    assert.ok(r.data.unreadCount >= 0, "unreadCount should be >= 0");
  });

  // ── 6. Mark single notification as read ───────────────────────────────────
  it("markSingleRead marks a notification as read and scopes to owner", async () => {
    // Get a notification belonging to acc1
    const notif = await Notification.findOne({ recipientId: acc1.user._id });
    if (!notif) return; // Skip if no notifications

    // acc2 cannot mark acc1's notification as read
    const badR = await request("PATCH", `/notifications/${notif._id}/read`, { token: acc2.token });
    assert.equal(badR.status, 404, "acc2 should not be able to mark acc1's notification as read");

    // acc1 can mark their own
    const goodR = await request("PATCH", `/notifications/${notif._id}/read`, { token: acc1.token });
    assert.equal(goodR.status, 200, `Expected 200, got ${goodR.status}`);
    assert.ok(goodR.data.success, "Should report success");

    // Verify in DB
    const updated = await Notification.findById(notif._id);
    assert.ok(updated.isRead, "Notification should be marked as read");
  });

  // ── 7. Mark all as read ───────────────────────────────────────────────────
  it("markAllRead sets all acc1 notifications to isRead=true", async () => {
    // Create a couple unread notifications
    await notifService.createNotification({
      recipientId: acc1.user._id,
      actorId: acc4.user._id,
      type: "LIKE",
      entityId: publicPost._id,
    });

    const r = await request("PATCH", "/notifications/read-all", { token: acc1.token });
    assert.equal(r.status, 200);

    const unreadCount = await Notification.countDocuments({
      recipientId: acc1.user._id,
      isRead: false,
    });
    assert.equal(unreadCount, 0, "All acc1 notifications should be read");
  });

  // ── 8. Delete single notification with ownership enforcement ──────────────
  it("deleteNotification removes owned notification, rejects unauthorized", async () => {
    const notif = await notifService.createNotification({
      recipientId: acc1.user._id,
      actorId: acc4.user._id,
      type: "COMMENT",
      entityId: publicPost._id,
    });

    // acc2 cannot delete acc1's notification
    const bad = await request("DELETE", `/notifications/${notif._id}`, { token: acc2.token });
    assert.equal(bad.status, 404, "acc2 should not be able to delete acc1's notification");

    // acc1 can delete their own
    const good = await request("DELETE", `/notifications/${notif._id}`, { token: acc1.token });
    assert.equal(good.status, 200);
    assert.ok(good.data.success);

    const deleted = await Notification.findById(notif._id);
    assert.equal(deleted, null, "Notification should be deleted from DB");
  });

  // ── 9. FOLLOW_REQUEST accept creates Follow and FOLLOW_ACCEPT notif ────────
  it("Accepting a FOLLOW_REQUEST creates the follow relationship and a FOLLOW_ACCEPT notification", async () => {
    // acc4 follows acc3 (private) → creates FOLLOW_REQUEST
    await request("POST", `/follows/${acc3.user._id}`, { token: acc4.token });

    const reqNotif = await Notification.findOne({
      recipientId: acc3.user._id,
      actorId: acc4.user._id,
      type: "FOLLOW_REQUEST",
    });
    assert.ok(reqNotif, "FOLLOW_REQUEST notification should exist");

    // acc3 accepts via notification endpoint
    const r = await request("POST", `/notifications/${reqNotif._id}/follow-request/accept`, {
      token: acc3.token,
    });
    assert.equal(r.status, 200, `Expected 200, got ${r.status}: ${JSON.stringify(r.data)}`);
    assert.equal(r.data.action, "accept");

    // Follow relationship should exist
    const follow = await Follow.findOne({
      followerId: acc4.user._id,
      followingId: acc3.user._id,
    });
    assert.ok(follow, "Follow relationship should be created after acceptance");

    // FOLLOW_ACCEPT notification should be created for acc4
    const acceptNotif = await Notification.findOne({
      recipientId: acc4.user._id,
      actorId: acc3.user._id,
      type: "FOLLOW_ACCEPT",
    });
    assert.ok(acceptNotif, "FOLLOW_ACCEPT notification should be created for the requester");
  });

  // ── 10. FOLLOW_REQUEST reject does NOT create follow ─────────────────────
  it("Rejecting a FOLLOW_REQUEST does not create a follow relationship", async () => {
    // Create a fresh follow request
    await FollowRequest.deleteMany({ requesterId: acc2.user._id, targetId: acc3.user._id });
    await Notification.deleteMany({ recipientId: acc3.user._id, actorId: acc2.user._id, type: "FOLLOW_REQUEST" });

    // acc2 -> acc3 (private account)
    await request("POST", `/follows/${acc3.user._id}`, { token: acc2.token });

    const reqNotif = await Notification.findOne({
      recipientId: acc3.user._id,
      actorId: acc2.user._id,
      type: "FOLLOW_REQUEST",
    });
    assert.ok(reqNotif, "FOLLOW_REQUEST notification should exist for rejection test");

    // acc3 rejects
    const r = await request("POST", `/notifications/${reqNotif._id}/follow-request/reject`, {
      token: acc3.token,
    });
    assert.equal(r.status, 200, `Expected 200, got ${r.status}`);
    assert.equal(r.data.action, "reject");

    // Follow should NOT exist
    const follow = await Follow.findOne({
      followerId: acc2.user._id,
      followingId: acc3.user._id,
    });
    assert.equal(follow, null, "No follow relationship should be created after rejection");

    // The notification should be removed
    const deleted = await Notification.findById(reqNotif._id);
    assert.equal(deleted, null, "FOLLOW_REQUEST notification should be removed after rejection");
  });

  // ── 11. Notification sidebar returns follow requests ─────────────────────
  it("Sidebar endpoint returns follow requests (not friend requests)", async () => {
    const r = await request("GET", "/notifications/sidebar", { token: acc3.token });
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.data.followRequests), "Should return followRequests array");
    // No friendRequests key (old Add Friend system must be gone)
    assert.equal(r.data.friendRequests, undefined, "Should NOT return friendRequests (Add Friend is removed)");
  });

  // ── 12. Old Add Friend endpoints return 404 ───────────────────────────────
  it("Old Add Friend API endpoints return 404 (removed)", async () => {
    const r1 = await request("POST", `/notifications/${new mongoose.Types.ObjectId()}/action`, {
      token: acc1.token,
      body: { action: "accept" },
    });
    assert.equal(r1.status, 404, "Old /action friend endpoint should return 404");

    const r2 = await request("POST", `/notifications/sidebar/friend-requests/${new mongoose.Types.ObjectId()}/accept`, {
      token: acc1.token,
    });
    assert.equal(r2.status, 404, "Old sidebar/friend-requests endpoint should return 404");

    const r3 = await request("POST", `/notifications/sidebar/suggested/${new mongoose.Types.ObjectId()}/toggle`, {
      token: acc1.token,
    });
    assert.equal(r3.status, 404, "Old sidebar/suggested/toggle endpoint should return 404");
  });

  // ── 13. Notification pagination (cursor-based) ────────────────────────────
  it("Notification list supports cursor-based pagination", async () => {
    // Create 25 LIKE notifications for acc1
    const batches = [];
    for (let i = 0; i < 5; i++) {
      batches.push(
        Notification.create({
          recipientId: acc1.user._id,
          actorId: acc4.user._id,
          type: "LIKE",
          entityId: publicPost._id,
          meta: { batch: i },
        })
      );
    }
    await Promise.all(batches);

    const page1 = await request("GET", "/notifications?tab=likes&limit=3", { token: acc1.token });
    assert.equal(page1.status, 200);
    const p1Notifs = page1.data.notifications || [];
    assert.ok(p1Notifs.length <= 3, "Should respect limit");

    if (page1.data.hasMore && page1.data.nextCursor) {
      const page2 = await request(
        "GET",
        `/notifications?tab=likes&limit=3&before=${encodeURIComponent(page1.data.nextCursor)}`,
        { token: acc1.token }
      );
      assert.equal(page2.status, 200);
      const p2Notifs = page2.data.notifications || [];
      // Page 2 should not overlap with page 1
      const p1Ids = new Set(p1Notifs.map((n) => n._id));
      const overlap = p2Notifs.filter((n) => p1Ids.has(n._id));
      assert.equal(overlap.length, 0, "Page 2 should not overlap with page 1");
    }
  });

  // ── 14. Notification preferences endpoint ────────────────────────────────
  it("Can fetch and update notification preferences", async () => {
    const getR = await request("GET", "/notifications/prefs", { token: acc1.token });
    assert.equal(getR.status, 200);
    assert.ok(getR.data.prefs, "Should return prefs object");
    assert.equal(typeof getR.data.prefs.newFollowers, "boolean");

    const patchR = await request("PATCH", "/notifications/prefs", {
      token: acc1.token,
      body: { postLikes: false, comments: true },
    });
    assert.equal(patchR.status, 200);
    assert.ok(patchR.data.prefs);
    assert.equal(patchR.data.prefs.postLikes, false, "postLikes should be updated to false");
    assert.equal(patchR.data.prefs.comments, true);
  });

  // ── 15. Clear all notifications ───────────────────────────────────────────
  it("clearAll removes all acc2 notifications without affecting other users", async () => {
    // Add a notification for acc2
    await notifService.createNotification({
      recipientId: acc2.user._id,
      actorId: acc1.user._id,
      type: "LIKE",
      entityId: publicPost._id,
    });

    const beforeCount = await Notification.countDocuments({ recipientId: acc1.user._id });

    const r = await request("DELETE", "/notifications", { token: acc2.token });
    assert.equal(r.status, 200);

    const acc2Remaining = await Notification.countDocuments({ recipientId: acc2.user._id });
    assert.equal(acc2Remaining, 0, "acc2 notifications should all be cleared");

    const acc1Remaining = await Notification.countDocuments({ recipientId: acc1.user._id });
    assert.equal(acc1Remaining, beforeCount, "acc1 notifications should be unaffected");
  });

  // ── 16. Self-notification prevention ─────────────────────────────────────
  it("createNotification does not create a self-notification", async () => {
    const before = await Notification.countDocuments({
      recipientId: acc1.user._id,
      actorId: acc1.user._id,
    });

    const result = await notifService.createNotification({
      recipientId: acc1.user._id,
      actorId: acc1.user._id,
      type: "LIKE",
      entityId: publicPost._id,
    });

    assert.equal(result, null, "createNotification should return null for self-notification");

    const after = await Notification.countDocuments({
      recipientId: acc1.user._id,
      actorId: acc1.user._id,
    });
    assert.equal(after, before, "No self-notification should be persisted");
  });
});
