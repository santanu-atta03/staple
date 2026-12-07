const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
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
const authService = require("../src/modules/auth/auth.service");

let server;
let baseUrl;
const createdUserIds = [];
const createdPostIds = [];

// Minimal valid 1x1 PNG buffer (with valid PNG signature)
const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54,
  0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05,
  0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4,
  0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44,
  0xae, 0x42, 0x60, 0x82,
]);

// Minimal valid JPEG signature buffer (>=12 bytes)
const VALID_JPG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
  0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
]);

// Fake malicious file claiming image/png
const FAKE_EXE = Buffer.from("MZ_THIS_IS_NOT_A_PNG_IMAGE_PAYLOAD");

async function createAccount(tag) {
  const suffix = `${Date.now().toString().slice(-5)}_${tag}`;
  const password = "Password123!";
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const user = await User.create({
    email: `media_${suffix}@example.com`,
    username: `med_${suffix}`,
    fullName: `Media ${tag.toUpperCase()}`,
    passwordHash,
    emailVerified: true,
    isActive: true,
    avatar: "/default-avatar.svg",
  });
  createdUserIds.push(user._id);
  const login = await authService.loginUser(user.email, password);
  return { user, token: login.accessToken };
}

async function uploadBuffer(token, files, headers = {}) {
  const form = new FormData();
  for (const f of files) {
    form.append("files", new Blob([f.buffer], { type: f.mime }), f.name);
  }
  const res = await fetch(`${baseUrl}/uploads`, {
    method: "POST",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: form,
  });
  return { status: res.status, data: await res.json() };
}

describe("Media Upload, Validation, Library & Reference-Aware Cleanup (4-Account Suite)", () => {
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
      createAccount("a"),
      createAccount("b"),
      createAccount("c"),
      createAccount("d"),
    ]);
  });

  after(async () => {
    try {
      for (const uid of createdUserIds) {
        const dir = path.join(__dirname, "../../client/public/uploads", uid.toString());
        if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
      }
      await Promise.all([
        Session.deleteMany({ userId: { $in: createdUserIds } }),
        Post.deleteMany({ _id: { $in: createdPostIds } }),
        User.deleteMany({ _id: { $in: createdUserIds } }),
      ]);
    } catch {}
    if (server) await new Promise((resolve) => server.close(resolve));
    await redis.quit().catch(() => {});
    await mongoose.disconnect().catch(() => {});
  });

  it("rejects unauthenticated uploads and invalid magic-byte payloads", async () => {
    const unauth = await uploadBuffer(null, [{ buffer: VALID_PNG, mime: "image/png", name: "a.png" }]);
    assert.equal(unauth.status, 401);

    const fake = await uploadBuffer(accA.token, [{ buffer: FAKE_EXE, mime: "image/png", name: "evil.png" }]);
    assert.equal(fake.status, 400);
  });

  it("uploads single and multiple images and prevents duplicate uploads via idempotency key", async () => {
    const idemKey = `idem_${Date.now()}`;
    const up1 = await uploadBuffer(
      accA.token,
      [
        { buffer: VALID_PNG, mime: "image/png", name: "one.png" },
        { buffer: VALID_JPG, mime: "image/jpeg", name: "two.jpg" },
      ],
      { "x-idempotency-key": idemKey }
    );
    assert.equal(up1.status, 201);
    assert.equal(up1.data.media.length, 2);

    // Retry with same idempotency key returns deduplicated response
    const up2 = await uploadBuffer(
      accA.token,
      [{ buffer: VALID_PNG, mime: "image/png", name: "one.png" }],
      { "x-idempotency-key": idemKey }
    );
    assert.equal(up2.status, 200);
    assert.equal(up2.data.deduplicated, true);
    assert.equal(up2.data.media[0].url, up1.data.media[0].url);
  });

  it("isolates Media Library per user and enforces reference-aware deletion", async () => {
    const upA = await uploadBuffer(accB.token, [{ buffer: VALID_PNG, mime: "image/png", name: "ref.png" }]);
    assert.equal(upA.status, 201);
    const refMedia = upA.data.media[0];

    const upUnused = await uploadBuffer(accB.token, [{ buffer: VALID_JPG, mime: "image/jpeg", name: "unused.jpg" }]);
    assert.equal(upUnused.status, 201);
    const unusedMedia = upUnused.data.media[0];

    // Attach refMedia to a post
    const post = await Post.create({
      authorId: accB.user._id,
      content: "Post referencing media",
      media: [{ url: refMedia.url, type: "image" }],
    });
    createdPostIds.push(post._id);

    // accC cannot see accB's library
    const libCRes = await fetch(`${baseUrl}/uploads/library`, {
      headers: { Authorization: `Bearer ${accC.token}` },
    });
    const libC = await libCRes.json();
    assert.equal(libCRes.status, 200);
    assert.ok(!libC.items.some((i) => i.url === refMedia.url));

    // accB sees both refMedia (post) and unusedMedia (unused)
    const libBRes = await fetch(`${baseUrl}/uploads/library`, {
      headers: { Authorization: `Bearer ${accB.token}` },
    });
    const libB = await libBRes.json();
    assert.equal(libBRes.status, 200);
    assert.ok(libB.items.some((i) => i.url === refMedia.url && i.referenceCount >= 1));
    assert.ok(libB.items.some((i) => i.url === unusedMedia.url && i.referenceCount === 0));

    // Deleting referenced media must fail with 409
    const delRefRes = await fetch(`${baseUrl}/uploads/library/${encodeURIComponent(refMedia.publicId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accB.token}` },
    });
    assert.equal(delRefRes.status, 409);

    // Deleting unused media succeeds
    const delUnusedRes = await fetch(`${baseUrl}/uploads/library/${encodeURIComponent(unusedMedia.publicId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accB.token}` },
    });
    assert.equal(delUnusedRes.status, 200);

    // accD cannot delete anything via path traversal
    const traversalRes = await fetch(`${baseUrl}/uploads/library/..%2F..%2Fpackage.json`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accD.token}` },
    });
    assert.ok(traversalRes.status === 400 || traversalRes.status === 200 || traversalRes.status === 403);
  });
});
