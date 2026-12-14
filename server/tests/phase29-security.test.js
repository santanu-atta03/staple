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
const Post = require("../src/modules/posts/post.model");
const Comment = require("../src/modules/comments/comment.model");
const Notification = require("../src/modules/notifications/notification.model");
const SecurityAuditLog = require("../src/modules/security/security-audit-log.model");
const ContentReport = require("../src/modules/security/content-report.model");
const BlockedDomainOrPattern = require("../src/modules/security/blocked-domain-pattern.model");
const AdminActionLog = require("../src/modules/admin/adminActionLog.model");
const twoFactorService = require("../src/modules/security/two-factor.service");
const authService = require("../src/modules/auth/auth.service");

let server;
let baseUrl;
const createdUserIds = [];
const createdPostIds = [];
const createdBlocklistIds = [];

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
  return { user, password, token: login.accessToken, sessionId: login.sessionId.toString() };
}

describe("Phase 29: Security, 2FA, Session Control, Anti-Spam & Moderation (4-Account Suite)", () => {
  let userA, userB, userC, userD;
  let spamPostId, reportId;

  before(async () => {
    await connectDB();
    server = http.createServer(app);
    initSocket(server);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    userA = await createAccount("p29_a");
    userB = await createAccount("p29_b");
    userC = await createAccount("p29_c");
    userD = await createAccount("p29_admin", {
      role: "admin",
      adminRoles: ["SuperAdmin", "Admin", "Moderator"],
    });
  });

  after(async () => {
    await Post.deleteMany({ _id: { $in: createdPostIds } });
    await Comment.deleteMany({ userId: { $in: createdUserIds } });
    await ContentReport.deleteMany({
      $or: [
        { reporterId: { $in: createdUserIds } },
        { targetOwnerId: { $in: createdUserIds } },
      ],
    });
    await BlockedDomainOrPattern.deleteMany({ _id: { $in: createdBlocklistIds } });
    await SecurityAuditLog.deleteMany({ userId: { $in: createdUserIds } });
    await Notification.deleteMany({
      $or: [
        { recipientId: { $in: createdUserIds } },
        { actorId: { $in: createdUserIds } },
      ],
    });
    await AdminActionLog.deleteMany({ adminId: { $in: createdUserIds } });
    await Session.deleteMany({ userId: { $in: createdUserIds } });
    await User.deleteMany({ _id: { $in: createdUserIds } });

    if (server) await new Promise((resolve) => server.close(resolve));
    await redis.quit().catch(() => {});
    await mongoose.disconnect().catch(() => {});
  });

  it("enables TOTP 2FA for User A, enforces login challenge, and invalidates used backup code", async () => {
    const setupRes = await request("POST", "/api/v1/security/2fa/setup", {
      token: userA.token,
      body: { password: userA.password },
    });
    assert.equal(setupRes.status, 200);
    assert.ok(setupRes.data.manualSecret);
    assert.ok(setupRes.data.qrDataUrl.startsWith("data:image/png;base64,"));

    const code = twoFactorService.generateTOTP(setupRes.data.manualSecret);
    const verifyRes = await request("POST", "/api/v1/security/2fa/verify-setup", {
      token: userA.token,
      body: { code },
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.enabled, true);
    assert.equal(verifyRes.data.backupCodes.length, 10);

    // Login now requires 2FA challenge
    const loginRes = await authService.loginUser(userA.user.email, userA.password);
    assert.equal(loginRes.requiresTwoFactor, true);
    assert.ok(loginRes.preAuthToken);

    const backupCode = verifyRes.data.backupCodes[0];
    const chalRes = await request("POST", "/api/v1/security/2fa/challenge", {
      body: { preAuthToken: loginRes.preAuthToken, code: backupCode },
    });
    assert.equal(chalRes.status, 200);
    assert.ok(chalRes.data.accessToken);

    // Reusing the same backup code fails with 401
    const loginRes2 = await authService.loginUser(userA.user.email, userA.password);
    const reuseRes = await request("POST", "/api/v1/security/2fa/challenge", {
      body: { preAuthToken: loginRes2.preAuthToken, code: backupCode },
    });
    assert.equal(reuseRes.status, 401);
  });

  it("revokes User A second session immediately (401 on revoked token) and manages hiddenWords", async () => {
    const secondSession = await authService.createSession(userA.user._id, {
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
      ipAddress: "198.51.100.10",
    });

    const listRes = await request("GET", "/api/v1/security/sessions", {
      token: userA.token,
    });
    assert.equal(listRes.status, 200);
    assert.ok(listRes.data.sessions.length >= 2);

    // Revoke second session
    const revRes = await request(
      "DELETE",
      `/api/v1/security/sessions/${secondSession.sessionId}`,
      { token: userA.token }
    );
    assert.equal(revRes.status, 200);

    // Revoked token must immediately fail with 401 (no fallback bypass!)
    const afterRevoke = await request("GET", "/api/v1/security/sessions", {
      token: secondSession.accessToken,
    });
    assert.equal(afterRevoke.status, 401);

    // Hidden words
    const hwRes = await request("PUT", "/api/v1/security/hidden-words", {
      token: userA.token,
      body: { hiddenWords: ["scamcoin", "free-nitro"] },
    });
    assert.equal(hwRes.status, 200);
    assert.deepEqual(hwRes.data.hiddenWords, ["scamcoin", "free-nitro"]);
  });

  it("blocks malicious domains, duplicate floods, and NoSQL operator injection", async () => {
    // Admin User D adds phishing domain to blocklist
    const blRes = await request("POST", "/api/v1/admin/moderation/blocklist", {
      token: userD.token,
      body: {
        type: "domain",
        value: "evil-phish-test.com",
        severity: "block",
        reason: "Phishing",
      },
    });
    assert.equal(blRes.status, 201);
    createdBlocklistIds.push(blRes.data.entry._id);

    // User C attempts to post blocked phishing domain -> 422
    const phishRes = await request("POST", "/api/v1/posts", {
      token: userC.token,
      body: { content: "Claim prize at https://evil-phish-test.com/login now!" },
    });
    assert.equal(phishRes.status, 422);

    // User C creates a normal post, then immediately posts duplicate -> 429
    const uniqueText = `Spam test post ${Date.now()}`;
    const p1 = await request("POST", "/api/v1/posts", {
      token: userC.token,
      body: { content: uniqueText },
    });
    assert.equal(p1.status, 201);
    spamPostId = p1.data.post._id;
    createdPostIds.push(spamPostId);

    const pDup = await request("POST", "/api/v1/posts", {
      token: userC.token,
      body: { content: uniqueText },
    });
    assert.equal(pDup.status, 429);

    // NoSQL operator injection keys are stripped from body/query
    const injRes = await request("GET", "/api/v1/users/search?q[$ne]=null", {
      token: userB.token,
    });
    assert.equal(injRes.status, 200);
  });

  it("handles User B report with evidenceSnapshot, duplicate 409, and Admin D resolution + suspension", async () => {
    const repRes = await request("POST", "/api/v1/reports", {
      token: userB.token,
      body: {
        targetType: "Post",
        targetId: spamPostId,
        reason: "scam_or_phishing",
        details: "Suspicious spam post",
      },
    });
    assert.equal(repRes.status, 201);
    reportId = repRes.data.report._id;
    assert.ok(repRes.data.report.evidenceSnapshot.textPreview.includes("Spam test post"));
    assert.equal(repRes.data.report.priority, "high");

    // Duplicate report by same user returns 409
    const dupRep = await request("POST", "/api/v1/reports", {
      token: userB.token,
      body: {
        targetType: "Post",
        targetId: spamPostId,
        reason: "spam",
      },
    });
    assert.equal(dupRep.status, 409);

    // Admin User D resolves report and suspends User C
    const resolveRes = await request(
      "PATCH",
      `/api/v1/admin/moderation/reports/${reportId}/resolve`,
      {
        token: userD.token,
        body: {
          status: "action_taken",
          action: "account_suspended",
          notes: "Confirmed spammer",
        },
      }
    );
    assert.equal(resolveRes.status, 200);
    assert.equal(resolveRes.data.report.status, "action_taken");

    // Suspended User C is immediately blocked from API (401/403)
    const cAfter = await request("POST", "/api/v1/posts", {
      token: userC.token,
      body: { content: "Trying to post while suspended" },
    });
    assert.ok([401, 403].includes(cAfter.status));
  });
});
