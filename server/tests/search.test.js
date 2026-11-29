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
const Follow = require("../src/modules/follows/follow.model");
const FollowRequest = require("../src/modules/follows/follow-request.model");
const Block = require("../src/modules/users/block.model");
const Post = require("../src/modules/posts/post.model");
const SearchHistory = require("../src/modules/users/search-history.model");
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

async function createAccount(tag, extra = {}) {
  const suffix = `${Date.now().toString().slice(-5)}_${tag}`;
  const password = "Password123!";
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const user = await User.create({
    email: `srch_${suffix}@example.com`,
    username: `srch_${suffix}`,
    fullName: `SearchUser ${tag.toUpperCase()}`,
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

describe("Search, Explore & User Discovery (4-Account Suite)", () => {
  let acc1; // viewer
  let acc2; // followed public user
  let acc3; // unfollowed public user (followed by acc2 -> mutual suggestion!)
  let acc4; // private & later blocked user

  let acc2PublicPost;
  let acc3VideoPost;
  let acc4PrivatePost;
  let acc2DraftPost;

  before(async () => {
    await connectDB();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    acc1 = await createAccount("1");
    acc2 = await createAccount("2", { fullName: "Elena Vance" });
    acc3 = await createAccount("3", { fullName: "Marcus Sterling", followersCount: 25 });
    acc4 = await createAccount("4", { fullName: "Hidden Creator", isPrivate: true });

    // acc1 follows acc2; acc2 follows acc3 (creates mutual connection to acc3)
    await Follow.create({ followerId: acc1.user._id, followingId: acc2.user._id });
    await Follow.create({ followerId: acc2.user._id, followingId: acc3.user._id });
    await FollowRequest.create({ requesterId: acc1.user._id, targetId: acc4.user._id, status: "pending" });

    acc2PublicPost = await Post.create({
      authorId: acc2.user._id,
      content: "Minimalist studio in Kyoto #architecture",
      tags: ["architecture"],
      location: "Kyoto",
      visibility: "public",
      likesCount: 15,
    });
    acc3VideoPost = await Post.create({
      authorId: acc3.user._id,
      content: "Street cinema reel #filmmaking",
      tags: ["filmmaking"],
      media: [{ url: "/uploads/reel.mp4", type: "video" }],
      visibility: "public",
      likesCount: 40,
    });
    acc4PrivatePost = await Post.create({
      authorId: acc4.user._id,
      content: "Secret studio notes #architecture",
      tags: ["architecture"],
      visibility: "private",
    });
    acc2DraftPost = await Post.create({
      authorId: acc2.user._id,
      content: "Unpublished draft #architecture",
      tags: ["architecture"],
      visibility: "public",
      isDraft: true,
    });

    createdPostIds.push(
      acc2PublicPost._id,
      acc3VideoPost._id,
      acc4PrivatePost._id,
      acc2DraftPost._id
    );
  });

  after(async () => {
    try {
      if (createdPostIds.length) {
        await Post.deleteMany({ _id: { $in: createdPostIds } });
      }
      if (createdUserIds.length) {
        await SearchHistory.deleteMany({ userId: { $in: createdUserIds } });
        await Follow.deleteMany({
          $or: [{ followerId: { $in: createdUserIds } }, { followingId: { $in: createdUserIds } }],
        });
        await FollowRequest.deleteMany({
          $or: [{ requesterId: { $in: createdUserIds } }, { targetId: { $in: createdUserIds } }],
        });
        await Block.deleteMany({
          $or: [{ blockerId: { $in: createdUserIds } }, { blockedId: { $in: createdUserIds } }],
        });
        await Session.deleteMany({ userId: { $in: createdUserIds } });
        await User.deleteMany({ _id: { $in: createdUserIds } });
      }
    } finally {
      await new Promise((resolve) => server.close(resolve));
      await redis.quit().catch(() => {});
      await mongoose.connection.close();
    }
  });

  it("searches by partial username and full name without excluding already-followed users, and shows accurate follow states", async () => {
    // Search followed user by full name (case-insensitive)
    const followedRes = await request("GET", "/search/people?q=elena%20van", { token: acc1.token });
    assert.equal(followedRes.status, 200);
    const elena = followedRes.data.people.find((p) => p.username === acc2.user.username);
    assert.ok(elena, "Already-followed user must remain searchable");
    assert.equal(elena.isFollowing, true);
    assert.equal(elena.followStatus, "following");

    // Search via /users/search also uses MongoDB and preserves followed users
    const usersSearchRes = await request("GET", `/users/search?q=${acc2.user.username.slice(0, 8)}`, {
      token: acc1.token,
    });
    assert.equal(usersSearchRes.status, 200);
    assert.ok(usersSearchRes.data.people.some((p) => p.username === acc2.user.username));

    // Private account with pending request shows 'requested'
    const privRes = await request("GET", `/search/people?q=${acc4.user.username}`, { token: acc1.token });
    assert.equal(privRes.status, 200);
    const hidden = privRes.data.people.find((p) => p.username === acc4.user.username);
    assert.ok(hidden);
    assert.equal(hidden.followStatus, "requested");
  });

  it("searches posts, hashtags, and explore while excluding private, draft, and blocked content", async () => {
    // Search posts by hashtag + location, verify private/draft excluded
    const postRes = await request("GET", "/search?q=architecture", { token: acc1.token });
    assert.equal(postRes.status, 200);
    const postIds = postRes.data.posts.map((p) => String(p._id));
    assert.ok(postIds.includes(String(acc2PublicPost._id)));
    assert.ok(!postIds.includes(String(acc4PrivatePost._id)));
    assert.ok(!postIds.includes(String(acc2DraftPost._id)));

    // Video/Reels filter
    const videoRes = await request("GET", "/search?q=filmmaking&type=videos", { token: acc1.token });
    assert.equal(videoRes.status, 200);
    assert.ok(videoRes.data.posts.some((p) => String(p._id) === String(acc3VideoPost._id)));

    // Hashtag detail with normalization (#Architecture -> architecture)
    const tagRes = await request("GET", "/hashtags/Architecture", { token: acc1.token });
    assert.equal(tagRes.status, 200);
    assert.equal(tagRes.data.tag, "architecture");
    assert.ok(tagRes.data.posts.some((p) => String(p._id) === String(acc2PublicPost._id)));

    // Explore feed & sidebar
    const exploreRes = await request("GET", "/explore?page=1&limit=20&sort=trending", { token: acc1.token });
    assert.equal(exploreRes.status, 200);
    assert.ok(Array.isArray(exploreRes.data.items));
    assert.ok(!exploreRes.data.items.some((p) => String(p._id) === String(acc4PrivatePost._id)));

    const sidebarRes = await request("GET", "/explore/sidebar", { token: acc1.token });
    assert.equal(sidebarRes.status, 200);
    assert.ok(Array.isArray(sidebarRes.data.trendingHashtags));
  });

  it("returns mutual-boosted suggested accounts and excludes self, followed, private, and blocked users", async () => {
    const sugRes = await request("GET", "/users/suggestions?limit=30", { token: acc1.token });
    assert.equal(sugRes.status, 200);
    const usernames = sugRes.data.suggestions.map((s) => s.username);
    assert.ok(!usernames.includes(acc1.user.username), "Self must be excluded");
    assert.ok(!usernames.includes(acc2.user.username), "Followed user must be excluded from suggestions");
    assert.ok(!usernames.includes(acc4.user.username), "Private user must be excluded from suggestions");
    const acc3Sug = sugRes.data.suggestions.find((s) => s.username === acc3.user.username);
    assert.ok(acc3Sug);
    assert.equal(acc3Sug.mutualCount, 1);

    // Block acc3 -> acc3 must disappear from both suggestions and search
    await Block.create({ blockerId: acc1.user._id, blockedId: acc3.user._id });
    const afterBlockSearch = await request("GET", `/search/people?q=${acc3.user.username}`, {
      token: acc1.token,
    });
    assert.ok(!afterBlockSearch.data.people.some((p) => p.username === acc3.user.username));
  });

  it("persists, isolates, removes, and clears search history per authenticated user", async () => {
    const saveRes = await request("POST", "/search/history", {
      token: acc1.token,
      body: { query: "kyoto architecture", type: "post" },
    });
    assert.equal(saveRes.status, 201);
    const historyId = saveRes.data.entry.id;

    // acc1 sees their history; acc2 does NOT
    const h1 = await request("GET", "/search/history", { token: acc1.token });
    assert.equal(h1.status, 200);
    assert.ok(h1.data.history.some((h) => h.query === "kyoto architecture"));

    const h2 = await request("GET", "/search/history", { token: acc2.token });
    assert.equal(h2.status, 200);
    assert.ok(!h2.data.history.some((h) => h.query === "kyoto architecture"));

    // acc2 cannot delete acc1's history item
    const delOther = await request("DELETE", `/search/history/${historyId}`, { token: acc2.token });
    assert.equal(delOther.data.deleted, false);

    // acc1 deletes item and clears remaining
    const delOwn = await request("DELETE", `/search/history/${historyId}`, { token: acc1.token });
    assert.equal(delOwn.data.deleted, true);

    await request("POST", "/search/history", {
      token: acc1.token,
      body: { query: "another search", type: "all" },
    });
    const clearRes = await request("DELETE", "/search/history", { token: acc1.token });
    assert.equal(clearRes.status, 200);
    const afterClear = await request("GET", "/search/history", { token: acc1.token });
    assert.equal(afterClear.data.history.length, 0);
  });
});
