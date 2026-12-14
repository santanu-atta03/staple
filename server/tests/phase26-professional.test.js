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
const Notification = require("../src/modules/notifications/notification.model");
const VerificationRequest = require("../src/modules/professional/verification-request.model");
const CreatorAnalyticsDaily = require("../src/modules/professional/creator-analytics-daily.model");
const ProfileInteractionEvent = require("../src/modules/professional/profile-interaction-event.model");
const AdminActionLog = require("../src/modules/admin/adminActionLog.model");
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

describe("Phase 26: Professional Creator Accounts & Verification (4-Account Suite)", () => {
  let userA, userB, userC, userD;
  let reqAId, reqBId;

  before(async () => {
    await connectDB();
    server = http.createServer(app);
    initSocket(server);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    userA = await createAccount("p26_creator");
    userB = await createAccount("p26_biz");
    userC = await createAccount("p26_viewer");
    userD = await createAccount("p26_admin", {
      role: "admin",
      adminRoles: ["SuperAdmin", "Admin"],
    });
  });

  after(async () => {
    await Post.deleteMany({ _id: { $in: createdPostIds } });
    await VerificationRequest.deleteMany({ userId: { $in: createdUserIds } });
    await CreatorAnalyticsDaily.deleteMany({ creatorId: { $in: createdUserIds } });
    await ProfileInteractionEvent.deleteMany({ creatorId: { $in: createdUserIds } });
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

  it("prevents checkmark spoofing and mass-assignment on profile update", async () => {
    const res = await request("PATCH", "/api/v1/users/me", {
      token: userC.token,
      body: {
        fullName: "Fake Admin ✔✅",
        bio: "Verified ✓",
        isVerified: true,
        role: "admin",
      },
    });
    assert.equal(res.status, 200);
    const updated = await User.findById(userC.user._id).lean();
    assert.equal(updated.fullName, "Fake Admin");
    assert.equal(updated.bio, "Verified");
    assert.equal(updated.verification?.isVerified, false);
    assert.equal(updated.role, "user");
  });

  it("switches User A to Creator & User B to Business, validates action button URLs, and exposes profile data", async () => {
    const switchA = await request("POST", "/api/v1/professional/switch-account", {
      token: userA.token,
      body: {
        accountType: "creator",
        category: "Software Developer",
        displayCategoryOnProfile: true,
      },
    });
    assert.equal(switchA.status, 200);
    assert.equal(switchA.data.accountType, "creator");

    // Reject javascript: action button URL
    const badBtn = await request("PATCH", "/api/v1/professional/profile", {
      token: userA.token,
      body: {
        actionButtons: [
          { type: "learn_more", label: "XSS", url: "javascript:alert(1)" },
        ],
      },
    });
    assert.equal(badBtn.status, 400);

    // Switch User B to business with contact info & Book Now button
    const switchB = await request("POST", "/api/v1/professional/switch-account", {
      token: userB.token,
      body: { accountType: "business", category: "Brand / Business" },
    });
    assert.equal(switchB.status, 200);

    const profB = await request("PATCH", "/api/v1/professional/profile", {
      token: userB.token,
      body: {
        displayContactInfoOnProfile: true,
        publicEmail: "hello@brand.test",
        actionButtons: [
          { type: "book_now", label: "Book Now", url: "https://brand.test/book" },
        ],
      },
    });
    assert.equal(profB.status, 200);
    assert.equal(profB.data.professionalProfile.actionButtons.length, 1);
  });

  it("deduplicates profile telemetry, computes analytics, and blocks personal account access (403)", async () => {
    // User C visits User B's profile twice -> deduplicated to 1 visit
    const t1 = await request(
      "POST",
      `/api/v1/professional/telemetry/${userB.user._id}`,
      { token: userC.token, body: { eventType: "profile_visit" } }
    );
    const t2 = await request(
      "POST",
      `/api/v1/professional/telemetry/${userB.user._id}`,
      { token: userC.token, body: { eventType: "profile_visit" } }
    );
    assert.equal(t1.status, 200);
    assert.equal(t1.data.recorded, true);
    assert.equal(t2.data.deduplicated, true);

    // User C clicks Book Now button
    const b1 = await request(
      "POST",
      `/api/v1/professional/telemetry/${userB.user._id}`,
      {
        token: userC.token,
        body: { eventType: "action_button_click", buttonType: "book_now" },
      }
    );
    assert.equal(b1.status, 200);
    assert.equal(b1.data.recorded, true);

    // User B reads analytics overview, timeseries, top content, audience
    const ov = await request("GET", "/api/v1/professional/analytics/overview?range=7d", {
      token: userB.token,
    });
    assert.equal(ov.status, 200);
    assert.equal(ov.data.overview.profileVisits, 1);
    assert.equal(ov.data.overview.actionButtonClicks, 1);

    const ts = await request("GET", "/api/v1/professional/analytics/timeseries?range=7d", {
      token: userB.token,
    });
    assert.equal(ts.status, 200);
    assert.equal(ts.data.series.length, 7);

    const aud = await request("GET", "/api/v1/professional/analytics/audience", {
      token: userB.token,
    });
    assert.equal(aud.status, 200);
    assert.equal(aud.data.audience.meetsPrivacyThreshold, false);

    // Personal account User C cannot access analytics (403)
    const cDenied = await request("GET", "/api/v1/professional/analytics/overview", {
      token: userC.token,
    });
    assert.equal(cDenied.status, 403);
  });

  it("handles verification application, duplicate 409, admin approve/reject/cooldown, and revoke", async () => {
    // User A applies
    const applyA = await request("POST", "/api/v1/verification/apply", {
      token: userA.token,
      body: {
        requestedBadgeType: "creator",
        legalFullName: "Alice Creator",
        category: "Software Developer",
        country: "India",
        documentType: "passport",
        documentFrontUrl: "https://private.cdn.local/kyc/alice.png",
        notabilityLinks: [{ url: "https://github.com/alice", description: "OSS" }],
      },
    });
    assert.equal(applyA.status, 201);
    reqAId = applyA.data.request._id;

    // Duplicate application returns 409
    const dupA = await request("POST", "/api/v1/verification/apply", {
      token: userA.token,
      body: {
        requestedBadgeType: "creator",
        legalFullName: "Alice Creator",
        category: "Software Developer",
        country: "India",
        documentType: "passport",
        documentFrontUrl: "https://private.cdn.local/kyc/alice.png",
      },
    });
    assert.equal(dupA.status, 409);

    // Non-admin User C cannot access admin verification queue (403)
    const nonAdmin = await request("GET", "/api/v1/admin/verification/requests", {
      token: userC.token,
    });
    assert.equal(nonAdmin.status, 403);

    // Admin User D approves User A
    const approveA = await request(
      "PATCH",
      `/api/v1/admin/verification/requests/${reqAId}/review`,
      {
        token: userD.token,
        body: { action: "approve", badgeType: "creator", reviewNotes: "Verified" },
      }
    );
    assert.equal(approveA.status, 200);
    assert.equal(approveA.data.verification.isVerified, true);
    assert.equal(approveA.data.verification.badgeType, "creator");

    // Public profile reflects verified badge
    const profA = await request(
      "GET",
      `/api/v1/users/profile/${userA.user.username}`,
      { token: userC.token }
    );
    assert.equal(profA.status, 200);
    assert.equal(profA.data.user.isVerified, true);
    assert.equal(profA.data.user.badgeType, "creator");

    // User B applies and Admin D rejects -> triggers cooldown
    const applyB = await request("POST", "/api/v1/verification/apply", {
      token: userB.token,
      body: {
        requestedBadgeType: "business",
        legalFullName: "Brand Co",
        category: "Brand / Business",
        country: "USA",
        documentType: "business_registration",
        documentFrontUrl: "https://private.cdn.local/kyc/brand.pdf",
      },
    });
    assert.equal(applyB.status, 201);
    reqBId = applyB.data.request._id;

    const rejectB = await request(
      "PATCH",
      `/api/v1/admin/verification/requests/${reqBId}/review`,
      {
        token: userD.token,
        body: {
          action: "reject",
          rejectionReason: "Insufficient notability links",
          cooldownDays: 30,
        },
      }
    );
    assert.equal(rejectB.status, 200);
    assert.equal(rejectB.data.request.status, "rejected");

    // Re-applying during cooldown returns 429
    const reapplyB = await request("POST", "/api/v1/verification/apply", {
      token: userB.token,
      body: {
        requestedBadgeType: "business",
        legalFullName: "Brand Co",
        category: "Brand / Business",
        country: "USA",
        documentType: "business_registration",
        documentFrontUrl: "https://private.cdn.local/kyc/brand.pdf",
      },
    });
    assert.equal(reapplyB.status, 429);

    // Admin D revokes User A's badge
    const revokeA = await request(
      "PATCH",
      `/api/v1/admin/verification/users/${userA.user._id}/revoke`,
      {
        token: userD.token,
        body: { revocationReason: "Policy violation" },
      }
    );
    assert.equal(revokeA.status, 200);
    assert.equal(revokeA.data.verification.isVerified, false);
    assert.equal(revokeA.data.verification.badgeType, "none");
  });
});
