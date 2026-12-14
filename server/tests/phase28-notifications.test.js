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
const Block = require("../src/modules/users/block.model");
const Post = require("../src/modules/posts/post.model");
const Notification = require("../src/modules/notifications/notification.model");
const PushSubscription = require("../src/modules/notifications/push-subscription.model");
const NotificationPreference = require("../src/modules/notifications/notification-preference.model");
const NotificationDeliveryLog = require("../src/modules/notifications/notification-delivery-log.model");
const webPushService = require("../src/modules/notifications/web-push.service");
const emailService = require("../src/modules/notifications/email.service");
const notificationDispatcher = require("../src/modules/notifications/notification-dispatcher.service");
const authService = require("../src/modules/auth/auth.service");

let server;
let baseUrl;
const createdUserIds = [];
const createdPostIds = [];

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
  return { status: res.status, data };
}

async function createAccount(prefix) {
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
  });
  createdUserIds.push(user._id);

  const login = await authService.loginUser(user.email, password);
  return { user, token: login.accessToken };
}

describe("Phase 28: Push Notifications & Email Delivery (4-Account Suite)", () => {
  let userA, userB, userC, userD;
  let postA;
  const pushCalls = [];
  const emailCalls = [];

  before(async () => {
    await connectDB();
    server = http.createServer(app);
    initSocket(server);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    userA = await createAccount("p28_a");
    userB = await createAccount("p28_b");
    userC = await createAccount("p28_c");
    userD = await createAccount("p28_d");

    // User A blocks User D
    await Block.create({ blockerId: userA.user._id, blockedId: userD.user._id });

    postA = await Post.create({
      authorId: userA.user._id,
      content: "Phase 28 test post",
      visibility: "public",
    });
    createdPostIds.push(postA._id);

    // Mock transports for deterministic push & email testing
    webPushService.setPushTransportOverride(async (sub, payload) => {
      if (sub.endpoint.includes("expired-endpoint")) {
        const err = new Error("Gone");
        err.statusCode = 410;
        throw err;
      }
      pushCalls.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
    });

    emailService.setEmailTransportOverride({
      sendMail: async (mailOptions) => {
        emailCalls.push(mailOptions);
        return { messageId: `mock-${emailCalls.length}@staple.local` };
      },
    });
  });

  after(async () => {
    webPushService.setPushTransportOverride(null);
    emailService.setEmailTransportOverride(null);
    await Post.deleteMany({ _id: { $in: createdPostIds } });
    await Notification.deleteMany({
      $or: [
        { recipientId: { $in: createdUserIds } },
        { actorId: { $in: createdUserIds } },
      ],
    });
    await PushSubscription.deleteMany({ userId: { $in: createdUserIds } });
    await NotificationPreference.deleteMany({ userId: { $in: createdUserIds } });
    await NotificationDeliveryLog.deleteMany({ userId: { $in: createdUserIds } });
    await Block.deleteMany({
      $or: [
        { blockerId: { $in: createdUserIds } },
        { blockedId: { $in: createdUserIds } },
      ],
    });
    await Session.deleteMany({ userId: { $in: createdUserIds } });
    await User.deleteMany({ _id: { $in: createdUserIds } });

    if (server) await new Promise((resolve) => server.close(resolve));
    await redis.quit().catch(() => {});
    await mongoose.disconnect().catch(() => {});
  });

  it("requires authentication on /api/v1/notifications and registers push subscriptions", async () => {
    const unauth = await request("GET", "/api/v1/notifications");
    assert.equal(unauth.status, 401);

    const vapidRes = await request("GET", "/api/v1/notifications/push/vapid-public-key");
    assert.equal(vapidRes.status, 200);
    assert.ok(vapidRes.data.publicKey.length > 10);

    const subRes = await request("POST", "/api/v1/notifications/push/subscribe", {
      token: userA.token,
      body: {
        endpoint: `https://push.staple.local/sub/${userA.user._id}`,
        keys: { p256dh: "p256dh_key", auth: "auth_key" },
        deviceId: "chrome-win",
        platform: "web",
        browser: "Chrome",
      },
    });
    assert.equal(subRes.status, 201);
    assert.equal(subRes.data.subscription.isActive, true);
  });

  it("groups burst notifications (User B & User C) and blocks User D triggers", async () => {
    const groupKey = `like:Post:${postA._id}`;

    // User B likes postA
    const n1 = await notificationDispatcher.dispatchNotification({
      recipientId: userA.user._id,
      actorId: userB.user._id,
      type: "like",
      groupKey,
      targetType: "Post",
      targetId: postA._id,
      deepLink: `/post/${postA._id}`,
      syncChannels: true,
    });
    assert.ok(n1);
    assert.equal(n1.actorsCount, 1);

    // User C likes same postA within window -> collapses into SAME notification row
    const n2 = await notificationDispatcher.dispatchNotification({
      recipientId: userA.user._id,
      actorId: userC.user._id,
      type: "like",
      groupKey,
      targetType: "Post",
      targetId: postA._id,
      deepLink: `/post/${postA._id}`,
      syncChannels: true,
    });
    assert.equal(n2._id.toString(), n1._id.toString());
    assert.equal(n2.actorsCount, 2);
    assert.equal(n2.actorIds.length, 2);

    // Blocked User D triggers notification -> suppressed completely
    const nBlocked = await notificationDispatcher.dispatchNotification({
      recipientId: userA.user._id,
      actorId: userD.user._id,
      type: "comment",
      targetType: "Post",
      targetId: postA._id,
      previewText: "Blocked comment",
      syncChannels: true,
    });
    assert.equal(nBlocked, null);

    // Verify User A push was delivered for User B & User C
    assert.ok(pushCalls.length >= 2);
  });

  it("enforces Quiet Hours for normal push while allowing critical security alerts", async () => {
    const pushCountBefore = pushCalls.length;
    const emailCountBefore = emailCalls.length;

    // Set Quiet Hours covering 00:00 -> 23:59 UTC (always active)
    await request("PATCH", "/api/v1/notifications/preferences", {
      token: userA.token,
      body: {
        quietHours: {
          enabled: true,
          startHour: 0,
          endHour: 23,
          timezone: "UTC",
          allowCriticalSecurity: true,
        },
        channels: {
          accountAndSecurity: { inApp: true, push: true, email: false },
        },
      },
    });

    // Normal comment notification during Quiet Hours -> push suppressed
    await notificationDispatcher.dispatchNotification({
      recipientId: userA.user._id,
      actorId: userB.user._id,
      type: "comment",
      targetType: "Post",
      targetId: postA._id,
      previewText: "Quiet hours test",
      priority: "normal",
      syncChannels: true,
    });
    assert.equal(pushCalls.length, pushCountBefore, "Normal push must be suppressed in Quiet Hours");

    const suppressedLog = await NotificationDeliveryLog.findOne({
      userId: userA.user._id,
      status: "suppressed_quiet_hours",
    }).lean();
    assert.ok(suppressedLog);

    // Critical security alert bypasses Quiet Hours & cannot disable security email
    await notificationDispatcher.dispatchNotification({
      recipientId: userA.user._id,
      actorId: userA.user._id,
      type: "security_alert",
      previewText: "New login detected",
      priority: "critical",
      idempotencyKey: `sec-${Date.now()}`,
      syncChannels: true,
    });
    assert.equal(pushCalls.length, pushCountBefore + 1);
    assert.equal(emailCalls.length, emailCountBefore + 1);
    assert.ok(emailCalls[emailCalls.length - 1].headers["List-Unsubscribe"]);

    // Disable quiet hours for subsequent tests
    await request("PATCH", "/api/v1/notifications/preferences", {
      token: userA.token,
      body: { quietHours: { enabled: false } },
    });
  });

  it("auto-deactivates 410 Gone push subscriptions and deduplicates emails by idempotencyKey", async () => {
    await request("POST", "/api/v1/notifications/push/subscribe", {
      token: userA.token,
      body: {
        endpoint: `https://push.staple.local/expired-endpoint/${userA.user._id}`,
        keys: { p256dh: "k1", auth: "a1" },
        deviceId: "old-device",
      },
    });

    const pushRes = await webPushService.sendPushToUser({
      userId: userA.user._id,
      title: "Cleanup Test",
      body: "Testing 410 Gone",
    });
    assert.equal(pushRes.deactivated, 1);

    const expiredDoc = await PushSubscription.findOne({
      endpoint: `https://push.staple.local/expired-endpoint/${userA.user._id}`,
    }).lean();
    assert.equal(expiredDoc.isActive, false);

    // Email idempotency check
    const idempKey = `welcome-${userA.user._id}-${Date.now()}`;
    const e1 = await emailService.sendTransactionalEmail({
      userId: userA.user._id,
      to: userA.user.email,
      templateName: "welcome_verification",
      subject: "Welcome",
      data: { body: "Hello!" },
      idempotencyKey: idempKey,
    });
    const e2 = await emailService.sendTransactionalEmail({
      userId: userA.user._id,
      to: userA.user.email,
      templateName: "welcome_verification",
      subject: "Welcome",
      data: { body: "Hello!" },
      idempotencyKey: idempKey,
    });
    assert.equal(e1.status, "sent");
    assert.equal(e2.status, "deduplicated");
  });

  it("supports one-click unsubscribe without auth, mark-seen, and read-all", async () => {
    const prefRes = await request("GET", "/api/v1/notifications/preferences", {
      token: userA.token,
    });
    const token = prefRes.data.preferences.unsubscribeToken;
    assert.ok(token);

    // Public unsubscribe without Authorization header
    const unsubRes = await request(
      "GET",
      `/api/v1/notifications/unsubscribe?token=${encodeURIComponent(token)}&category=mentionsAndTags`
    );
    assert.equal(unsubRes.status, 200);
    assert.equal(unsubRes.data.unsubscribed, true);

    const prefAfter = await NotificationPreference.findOne({
      userId: userA.user._id,
    }).lean();
    assert.equal(prefAfter.channels.mentionsAndTags.email, false);
    assert.equal(prefAfter.channels.accountAndSecurity.email, true);

    // Mark seen & read-all
    const seenRes = await request("PATCH", "/api/v1/notifications/mark-seen", {
      token: userA.token,
    });
    assert.equal(seenRes.status, 200);
    assert.equal(seenRes.data.unseenCount, 0);

    const readAllRes = await request("PATCH", "/api/v1/notifications/read-all", {
      token: userA.token,
    });
    assert.equal(readAllRes.status, 200);

    const countAfter = await request("GET", "/api/v1/notifications/unread-count", {
      token: userA.token,
    });
    assert.equal(countAfter.data.unreadCount, 0);
  });
});
