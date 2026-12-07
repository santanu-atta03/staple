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
const Conversation = require("../src/modules/messages/conversation.model");
const SearchHistory = require("../src/modules/users/search-history.model");
const authService = require("../src/modules/auth/auth.service");

let server;
let baseUrl;
const createdUserIds = [];
const createdPostIds = [];
const createdConvIds = [];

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
    email: `gs_${suffix}@example.com`,
    username: `gs_${suffix}`,
    fullName: `GlobalSearch ${tag.toUpperCase()}`,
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

describe("Global Search & Messaging Recipient Search (5-Account Suite)", () => {
  let acc1; // viewer
  let acc2; // followed public user with existing conversation
  let acc3; // private user with pending follow request
  let acc4; // allowMessagesFrom: "nobody"
  let acc5; // blocked user

  before(async () => {
    await connectDB();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    const ts = Date.now().toString().slice(-5);
    [acc1, acc2, acc3, acc4, acc5] = await Promise.all([
      createAccount("viewer"),
      createAccount("alpha", { username: `alex_${ts}`, fullName: "Alex Mercer", followersCount: 5 }),
      createAccount("private", { username: `alex_pro_${ts}`, fullName: "Alex Pro", isPrivate: true, followersCount: 500 }),
      createAccount("nobodymsg", {
        privacySettings: { allowMessagesFrom: "nobody" },
      }),
      createAccount("blocked"),
    ]);

    await Follow.create({ followerId: acc1.user._id, followingId: acc2.user._id });
    await FollowRequest.create({ requesterId: acc1.user._id, targetId: acc3.user._id, status: "pending" });
    await Block.create({ blockerId: acc1.user._id, blockedId: acc5.user._id });

    const conv = await Conversation.create({
      participants: [acc1.user._id, acc2.user._id],
      isGroup: false,
    });
    createdConvIds.push(conv._id);

    const [p1, p2] = await Post.create([
      {
        authorId: acc2.user._id,
        content: "Sunset over Kyoto bridge",
        tags: ["kyoto", "travel"],
        visibility: "public",
      },
      {
        authorId: acc2.user._id,
        content: "Street reel in Osaka",
        tags: ["osaka"],
        visibility: "public",
        media: [{ url: "/uploads/osaka.mp4", type: "video" }],
      },
    ]);
    createdPostIds.push(p1._id, p2._id);
  });

  after(async () => {
    try {
      await Promise.all([
        Session.deleteMany({ userId: { $in: createdUserIds } }),
        Follow.deleteMany({ $or: [{ followerId: { $in: createdUserIds } }, { followingId: { $in: createdUserIds } }] }),
        FollowRequest.deleteMany({ $or: [{ requesterId: { $in: createdUserIds } }, { targetId: { $in: createdUserIds } }] }),
        Block.deleteMany({ $or: [{ blockerId: { $in: createdUserIds } }, { blockedId: { $in: createdUserIds } }] }),
        Conversation.deleteMany({ _id: { $in: createdConvIds } }),
        Post.deleteMany({ _id: { $in: createdPostIds } }),
        SearchHistory.deleteMany({ userId: { $in: createdUserIds } }),
        User.deleteMany({ _id: { $in: createdUserIds } }),
      ]);
    } catch {}
    if (server) await new Promise((resolve) => server.close(resolve));
    await redis.quit().catch(() => {});
    await mongoose.disconnect().catch(() => {});
  });

  it("ranks exact username match above higher-follower partial match and keeps followed & requested statuses accurate", async () => {
    const res = await request(
      "GET",
      `/search/people?q=${encodeURIComponent(acc2.user.username.toUpperCase())}`,
      { token: acc1.token }
    );
    assert.equal(res.status, 200);
    assert.ok(res.data.people.length >= 1);
    assert.equal(res.data.people[0].username, acc2.user.username);
    assert.equal(res.data.people[0].isFollowing, true);
    assert.equal(res.data.people[0].followStatus, "following");

    const reqRes = await request(
      "GET",
      `/search/people?q=${encodeURIComponent(acc3.user.username)}`,
      { token: acc1.token }
    );
    assert.equal(reqRes.status, 200);
    const found3 = reqRes.data.people.find((p) => p.username === acc3.user.username);
    assert.ok(found3);
    assert.equal(found3.isRequested, true);
    assert.equal(found3.followStatus, "requested");
  });

  it("supports typo-tolerant people search and excludes blocked users", async () => {
    // Typo: "Alxe Mercer" instead of "Alex Mercer"
    const typoRes = await request("GET", "/search/people?q=Alxe", { token: acc1.token });
    assert.equal(typoRes.status, 200);
    assert.ok(typoRes.data.people.some((p) => p.username === acc2.user.username));

    const blockedRes = await request(
      "GET",
      `/search/people?q=${encodeURIComponent(acc5.user.username)}`,
      { token: acc1.token }
    );
    assert.equal(blockedRes.status, 200);
    assert.ok(!blockedRes.data.people.some((p) => p.username === acc5.user.username));
  });

  it("keeps followed users & existing conversations discoverable in messaging recipient search while enforcing allowMessagesFrom", async () => {
    const msgRes = await request(
      "GET",
      `/messages/people?q=${encodeURIComponent(acc2.user.username)}`,
      { token: acc1.token }
    );
    assert.equal(msgRes.status, 200);
    const found2 = msgRes.data.people.find((p) => p.username === acc2.user.username);
    assert.ok(found2, "Followed user with existing conversation must remain discoverable");
    assert.ok(found2.existingConversationId);

    const nobodyRes = await request(
      "GET",
      `/messages/people?q=${encodeURIComponent(acc4.user.username)}`,
      { token: acc1.token }
    );
    assert.equal(nobodyRes.status, 200);
    assert.ok(!nobodyRes.data.people.some((p) => p.username === acc4.user.username));
  });

  it("searches posts, reels, hashtags, and protects search history per user", async () => {
    const globalRes = await request("GET", "/search?q=osaka&type=reels", { token: acc1.token });
    assert.equal(globalRes.status, 200);
    assert.ok(globalRes.data.posts.some((p) => p.content.includes("Osaka")));

    const unauthHistory = await request("GET", "/search/history");
    assert.equal(unauthHistory.status, 401);

    const saveRes = await request("POST", "/search/history", {
      token: acc1.token,
      body: { query: "kyoto", type: "post" },
    });
    assert.equal(saveRes.status, 201);

    const hist2 = await request("GET", "/search/history", { token: acc2.token });
    assert.equal(hist2.status, 200);
    assert.ok(!hist2.data.history.some((h) => h.query === "kyoto"));

    const clearRes = await request("DELETE", "/search/history", { token: acc1.token });
    assert.equal(clearRes.status, 200);
  });
});
