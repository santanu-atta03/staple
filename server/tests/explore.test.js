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
const Block = require("../src/modules/users/block.model");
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
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function createTestAccount(tag, extra = {}) {
  const suffix = `${Date.now().toString().slice(-5)}_${tag}`;
  const password = "Password123!";
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const user = await User.create({
    email: `explore_${suffix}@example.com`,
    username: `exp_${suffix}`,
    fullName: `Explore ${tag}`,
    passwordHash,
    emailVerified: true,
    isActive: true,
    avatar: "/default-avatar.svg",
    ...extra,
  });
  createdUserIds.push(user._id);
  const login = await authService.loginUser(user.email, password);
  return { user, token: login.accessToken };
}

describe("Explore, Trending, Discovery & Recommendation System (4-Account Integration Suite)", () => {
  let accA;
  let accB;
  let accC;
  let accD;
  let postB1;
  let postB2;
  let postB3;
  let postC1;
  let postCReel;
  let postDPrivate;
  let postDeleted;

  before(async () => {
    await connectDB();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    [accA, accB, accC, accD] = await Promise.all([
      createTestAccount("a"),
      createTestAccount("b"),
      createTestAccount("c"),
      createTestAccount("d", { isPrivate: true }),
    ]);

    [postB1, postB2, postB3, postC1, postCReel, postDPrivate, postDeleted] = await Post.create([
      {
        authorId: accB.user._id,
        content: "Brutalist concrete pavilion in Kyoto",
        tags: ["Architecture", "kyoto"],
        location: "Kyoto, Japan",
        likesCount: 25,
        commentsCount: 5,
        visibility: "public",
        media: [{ url: "/uploads/test1.jpg", type: "image" }],
      },
      {
        authorId: accB.user._id,
        content: "Minimalist studio desk setup",
        tags: ["architecture", "design"],
        likesCount: 20,
        visibility: "public",
        media: [{ url: "/uploads/test2.jpg", type: "image" }],
      },
      {
        authorId: accB.user._id,
        content: "Third post from B for diversity check",
        tags: ["design"],
        likesCount: 18,
        visibility: "public",
        media: [{ url: "/uploads/test3.jpg", type: "image" }],
      },
      {
        authorId: accC.user._id,
        content: "Analog film photography walk",
        tags: ["photography", "film"],
        likesCount: 15,
        visibility: "public",
        media: [{ url: "/uploads/test4.jpg", type: "image" }],
      },
      {
        authorId: accC.user._id,
        content: "Nighttime Tokyo street reel",
        tags: ["photography", "tokyo"],
        likesCount: 30,
        commentsCount: 8,
        visibility: "public",
        media: [{ url: "/uploads/reel1.mp4", type: "video" }],
      },
      {
        authorId: accD.user._id,
        content: "Private account post must not leak",
        tags: ["architecture"],
        visibility: "public",
      },
      {
        authorId: accB.user._id,
        content: "Deleted post must not appear",
        tags: ["architecture"],
        isDeleted: true,
        visibility: "public",
      },
    ]);
    createdPostIds.push(
      postB1._id,
      postB2._id,
      postB3._id,
      postC1._id,
      postCReel._id,
      postDPrivate._id,
      postDeleted._id
    );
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
        Block.deleteMany({
          $or: [
            { blockerId: { $in: createdUserIds } },
            { blockedId: { $in: createdUserIds } },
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

  it("paginates Explore feed and excludes private-account and deleted posts", async () => {
    const page1 = await request("GET", "/explore?page=1&limit=2", { token: accA.token });
    assert.equal(page1.status, 200);
    assert.equal(page1.data.items.length, 2);
    assert.equal(page1.data.hasMore, true);

    const allRes = await request("GET", "/explore?page=1&limit=40", { token: accA.token });
    const ids = allRes.data.items.map((p) => p._id.toString());
    assert.ok(!ids.includes(postDPrivate._id.toString()));
    assert.ok(!ids.includes(postDeleted._id.toString()));
    assert.ok(ids.includes(postB1._id.toString()));
  });

  it("filters Trending Reels and location-based discovery", async () => {
    const reelsRes = await request("GET", "/explore?view=reels&sort=trending", { token: accA.token });
    assert.equal(reelsRes.status, 200);
    const reelIds = reelsRes.data.items.map((p) => p._id.toString());
    assert.ok(reelIds.includes(postCReel._id.toString()));
    assert.ok(!reelIds.includes(postB1._id.toString()));

    const locRes = await request("GET", "/explore?location=Kyoto", { token: accA.token });
    assert.equal(locRes.status, 200);
    const locIds = locRes.data.items.map((p) => p._id.toString());
    assert.ok(locIds.includes(postB1._id.toString()));
    assert.ok(!locIds.includes(postC1._id.toString()));
  });

  it("returns normalized hashtag details and live topics", async () => {
    const tagRes = await request("GET", "/explore/hashtags/Architecture", { token: accA.token });
    assert.equal(tagRes.status, 200);
    assert.equal(tagRes.data.tag, "architecture");
    const tagPostIds = tagRes.data.posts.map((p) => p._id.toString());
    assert.ok(tagPostIds.includes(postB1._id.toString()));
    assert.ok(tagPostIds.includes(postB2._id.toString()));
    assert.ok(!tagPostIds.includes(postDPrivate._id.toString()));

    const topicsRes = await request("GET", "/explore/topics", { token: accA.token });
    assert.equal(topicsRes.status, 200);
    assert.ok(Array.isArray(topicsRes.data.topics));
    assert.ok(topicsRes.data.topics.length >= 1);
  });

  it("keeps followed users searchable in people search while excluding them from new creator suggestions", async () => {
    await Follow.create({ followerId: accA.user._id, followingId: accB.user._id });

    const searchRes = await request(
      "GET",
      `/search/people?q=${encodeURIComponent(accB.user.username)}`,
      { token: accA.token }
    );
    assert.equal(searchRes.status, 200);
    const foundB = searchRes.data.people.find((p) => p.username === accB.user.username);
    assert.ok(foundB);
    assert.equal(foundB.isFollowing, true);

    const sidebarRes = await request("GET", "/explore/sidebar", { token: accA.token });
    assert.equal(sidebarRes.status, 200);
    const suggestedIds = sidebarRes.data.creators.map((c) => c.id);
    assert.ok(!suggestedIds.includes(accB.user._id.toString()));
  });

  it("enforces recommendation feedback and blocks in Explore", async () => {
    const unauthFeedback = await request("POST", "/explore/feedback", {
      body: { action: "not_interested", postId: postB1._id },
    });
    assert.equal(unauthFeedback.status, 401);

    // Hide postB2 via feedback
    const fbPost = await request("POST", "/explore/feedback", {
      token: accA.token,
      body: { action: "not_interested", postId: postB2._id },
    });
    assert.equal(fbPost.status, 200);

    // Block accC
    await Block.create({ blockerId: accA.user._id, blockedId: accC.user._id });

    const afterRes = await request("GET", "/explore?page=1&limit=40", { token: accA.token });
    const ids = afterRes.data.items.map((p) => p._id.toString());
    assert.ok(!ids.includes(postB2._id.toString()));
    assert.ok(!ids.includes(postC1._id.toString()));
    assert.ok(!ids.includes(postCReel._id.toString()));
  });
});
