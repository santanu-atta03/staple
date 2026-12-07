const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const http = require("node:http");

require("dotenv").config({ path: path.join(__dirname, "../.env") });
const mongoose = require("mongoose");
const argon2 = require("argon2");

const connectDB = require("../src/config/database");
const redis = require("../src/config/redis");
const app = require("../src/app");
const User = require("../src/modules/users/user.model");
const Session = require("../src/modules/auth/session.model");
const Post = require("../src/modules/posts/post.model");
const Follow = require("../src/modules/follows/follow.model");
const Notification = require("../src/modules/notifications/notification.model");
const authService = require("../src/modules/auth/auth.service");
const notifService = require("../src/modules/notifications/notification.service");
const feedService = require("../src/modules/feed/feed.service");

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
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function createTestAccount(tag) {
  const suffix = `${Date.now().toString().slice(-5)}_${tag}`;
  const password = "Password123!";
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const user = await User.create({
    email: `settings_${suffix}@example.com`,
    username: `set_${suffix}`,
    fullName: `Settings ${tag}`,
    passwordHash,
    emailVerified: true,
    isActive: true,
    avatar: "/default-avatar.svg",
  });
  createdUserIds.push(user._id);
  const login = await authService.loginUser(user.email, password);
  return { user, token: login.accessToken };
}

describe("Settings, Accessibility & Personalization System (4-Account Integration Suite)", () => {
  let accA;
  let accB;
  let accC;
  let accD;

  before(async () => {
    await connectDB();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    [accA, accB, accC, accD] = await Promise.all([
      createTestAccount("a"),
      createTestAccount("b"),
      createTestAccount("c"),
      createTestAccount("d"),
    ]);
  });

  after(async () => {
    try {
      await Promise.all([
        Session.deleteMany({ userId: { $in: createdUserIds } }),
        Post.deleteMany({ _id: { $in: createdPostIds } }),
        Follow.deleteMany({
          $or: [
            { followerId: { $in: createdUserIds } },
            { followingId: { $in: createdUserIds } },
          ],
        }),
        Notification.deleteMany({
          $or: [
            { recipientId: { $in: createdUserIds } },
            { actorId: { $in: createdUserIds } },
          ],
        }),
        User.deleteMany({ _id: { $in: createdUserIds } }),
      ]);
    } catch {}
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await redis.quit().catch(() => {});
    await mongoose.disconnect().catch(() => {});
  });

  it("rejects unauthenticated access to settings and storage", async () => {
    const res1 = await request("GET", "/settings");
    assert.equal(res1.status, 401);
    const res2 = await request("GET", "/settings/storage");
    assert.equal(res2.status, 401);
  });

  it("persists theme, accent, font size, density, accessibility, and language settings per user", async () => {
    const patchRes = await request("PATCH", "/settings", {
      token: accA.token,
      body: {
        appearance: {
          theme: "dark",
          accentColor: "indigo",
          fontSize: "large",
          density: "compact",
        },
        accessibility: {
          largerText: true,
          reducedMotion: true,
          highContrast: true,
          alwaysShowCaptions: true,
          screenReaderHints: true,
          keyboardShortcuts: false,
        },
        language: {
          language: "es",
          dateFormat: "YYYY-MM-DD",
          timeFormat: "24h",
        },
      },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.data.settings.appearance.theme, "dark");
    assert.equal(patchRes.data.settings.appearance.accentColor, "indigo");
    assert.equal(patchRes.data.settings.accessibility.reducedMotion, true);
    assert.equal(patchRes.data.settings.language.language, "es");
    assert.equal(patchRes.data.settings.language.timeFormat, "24h");

    // Verify fresh GET (simulating refresh / second device) returns persisted settings for accA
    const getA = await request("GET", "/settings", { token: accA.token });
    assert.equal(getA.status, 200);
    assert.equal(getA.data.settings.appearance.theme, "dark");
    assert.equal(getA.data.settings.language.language, "es");

    // Verify accB remains isolated with default light/en settings
    const getB = await request("GET", "/settings", { token: accB.token });
    assert.equal(getB.status, 200);
    assert.equal(getB.data.settings.appearance.theme, "light");
    assert.equal(getB.data.settings.language.language, "en");
  });

  it("validates invalid theme, language, and quiet hours formats", async () => {
    const badTheme = await request("PATCH", "/settings", {
      token: accB.token,
      body: { appearance: { theme: "invalid_theme" } },
    });
    assert.equal(badTheme.status, 400);

    const badLang = await request("PATCH", "/settings", {
      token: accB.token,
      body: { language: { language: "zz" } },
    });
    assert.equal(badLang.status, 400);

    const badQuiet = await request("PATCH", "/settings", {
      token: accB.token,
      body: { notifications: { quietHoursStart: "99:99" } },
    });
    assert.equal(badQuiet.status, 400);
  });

  it("persists notification preferences, quiet hours, and preview privacy in notification service", async () => {
    const patchRes = await request("PATCH", "/settings", {
      token: accC.token,
      body: {
        notifications: {
          quietHoursEnabled: true,
          quietHoursStart: "00:00",
          quietHoursEnd: "23:59",
          hidePreviewContent: true,
          notificationSound: false,
          showUnreadBadge: false,
        },
      },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.data.settings.notifications.quietHoursEnabled, true);
    assert.equal(patchRes.data.settings.notifications.hidePreviewContent, true);

    const notif = await notifService.createNotification({
      recipientId: accC.user._id,
      actorId: accD.user._id,
      type: "COMMENT",
      meta: { preview: "Secret comment text" },
    });
    assert.ok(notif);
    assert.equal(notif.meta.quieted, true);
    assert.equal(notif.meta.preview, "New activity");
  });

  it("enforces muted accounts, muted words, and hidden posts in feed service", async () => {
    const postVisible = await Post.create({
      authorId: accB.user._id,
      content: "Editorial architecture showcase",
      visibility: "public",
    });
    const postMutedWord = await Post.create({
      authorId: accB.user._id,
      content: "Huge spoilers about the finale",
      visibility: "public",
    });
    const postMutedAuthor = await Post.create({
      authorId: accD.user._id,
      content: "Daily update from D",
      visibility: "public",
    });
    createdPostIds.push(postVisible._id, postMutedWord._id, postMutedAuthor._id);

    // accA follows accB and accD
    await Follow.create([
      { followerId: accA.user._id, followingId: accB.user._id },
      { followerId: accA.user._id, followingId: accD.user._id },
    ]);

    // accA mutes word "spoilers" and mutes account accD
    const wordRes = await request("POST", "/settings/muted-words", {
      token: accA.token,
      body: { word: "spoilers" },
    });
    assert.equal(wordRes.status, 200);

    const muteRes = await request("POST", "/settings/muted-accounts", {
      token: accA.token,
      body: { username: accD.user.username },
    });
    assert.equal(muteRes.status, 201);

    const feedBeforeHide = await feedService.getRankedHomeFeed(accA.user._id, {
      tab: "following",
      page: 1,
      limit: 20,
    });
    const idsBefore = feedBeforeHide.posts.map((p) => (p._id || p.id).toString());
    assert.ok(idsBefore.includes(postVisible._id.toString()));
    assert.ok(!idsBefore.includes(postMutedWord._id.toString()));
    assert.ok(!idsBefore.includes(postMutedAuthor._id.toString()));

    // Now hide postVisible
    const hideRes = await request("POST", `/settings/hidden-posts/${postVisible._id}`, {
      token: accA.token,
    });
    assert.equal(hideRes.status, 200);

    const feedAfterHide = await feedService.getRankedHomeFeed(accA.user._id, {
      tab: "following",
      page: 1,
      limit: 20,
    });
    const idsAfter = feedAfterHide.posts.map((p) => (p._id || p.id).toString());
    assert.ok(!idsAfter.includes(postVisible._id.toString()));
  });

  it("persists messaging preferences and returns scoped storage & archive data", async () => {
    const msgPatch = await request("PATCH", "/settings", {
      token: accD.token,
      body: {
        privacy: {
          allowMessagesFrom: "followers",
          allowGroupInvites: "nobody",
          allowMentions: "followers",
          typingIndicators: false,
          readReceipts: false,
        },
      },
    });
    assert.equal(msgPatch.status, 200);
    assert.equal(msgPatch.data.settings.privacy.allowMessagesFrom, "followers");
    assert.equal(msgPatch.data.settings.privacy.allowGroupInvites, "nobody");
    assert.equal(msgPatch.data.settings.privacy.typingIndicators, false);

    const storageRes = await request("GET", "/settings/storage", { token: accD.token });
    assert.equal(storageRes.status, 200);
    assert.equal(typeof storageRes.data.storage.postsCount, "number");
    assert.equal(typeof storageRes.data.storage.activeSessionsCount, "number");

    const archiveRes = await request("POST", "/settings/archive", { token: accD.token });
    assert.equal(archiveRes.status, 200);
    assert.equal(archiveRes.data.exportData.account.username, accD.user.username);
  });

  it("prevents self-muting and role escalation via settings PATCH", async () => {
    const selfMute = await request("POST", "/settings/muted-accounts", {
      token: accA.token,
      body: { username: accA.user.username },
    });
    assert.equal(selfMute.status, 400);

    await request("PATCH", "/settings", {
      token: accA.token,
      body: { role: "admin", adminRoles: ["SuperAdmin"] },
    });
    const freshA = await User.findById(accA.user._id).select("role adminRoles").lean();
    assert.equal(freshA.role, "user");
    assert.deepEqual(freshA.adminRoles, []);
  });
});
