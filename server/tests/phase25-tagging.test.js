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
const Notification = require("../src/modules/notifications/notification.model");
const Hashtag = require("../src/modules/tagging/hashtag.model");
const HashtagUsage = require("../src/modules/tagging/hashtag-usage.model");
const Mention = require("../src/modules/tagging/mention.model");
const MediaTag = require("../src/modules/tagging/media-tag.model");
const taggingService = require("../src/modules/tagging/tagging.service");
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

describe("Phase 25: Hashtags, Mentions & Media Tagging (4-Account Suite)", () => {
  let userA, userB, userC, userD;
  let postId;
  let tagBId, tagCId;
  const uniqueTag1 = `staplelaunch${Date.now()}`;
  const uniqueTag2 = `mernstack${Date.now()}`;
  const uniqueTag3 = `typescript${Date.now()}`;

  before(async () => {
    await connectDB();
    server = http.createServer(app);
    initSocket(server);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    userA = await createAccount("p25_a");
    userB = await createAccount("p25_b", { requireTagApproval: false });
    userC = await createAccount("p25_c", { requireTagApproval: true });
    userD = await createAccount("p25_d");

    // User B follows User A
    await Follow.create({ followerId: userB.user._id, followingId: userA.user._id });
    // User A blocks User D
    await Block.create({ blockerId: userA.user._id, blockedId: userD.user._id });

    createdTags.push(uniqueTag1, uniqueTag2, uniqueTag3);
  });

  after(async () => {
    await Post.deleteMany({ _id: { $in: createdPostIds } });
    await HashtagUsage.deleteMany({ tag: { $in: createdTags } });
    await Hashtag.deleteMany({ tag: { $in: createdTags } });
    await Mention.deleteMany({
      $or: [
        { actorUserId: { $in: createdUserIds } },
        { mentionedUserId: { $in: createdUserIds } },
      ],
    });
    await MediaTag.deleteMany({
      $or: [
        { taggedByUserId: { $in: createdUserIds } },
        { taggedUserId: { $in: createdUserIds } },
      ],
    });
    await Notification.deleteMany({
      $or: [
        { recipientId: { $in: createdUserIds } },
        { actorId: { $in: createdUserIds } },
      ],
    });
    await Follow.deleteMany({
      $or: [
        { followerId: { $in: createdUserIds } },
        { followingId: { $in: createdUserIds } },
      ],
    });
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

  it("parses hashtags & mentions safely while ignoring URLs and duplicates", () => {
    const text = `Check https://example.com/#ignoreme and #${uniqueTag1} #${uniqueTag1.toUpperCase()} @${userB.user.username} @${userB.user.username}`;
    const tags = taggingService.parseHashtags(text);
    const mentions = taggingService.parseMentions(text);
    assert.equal(tags.length, 1);
    assert.equal(tags[0].tag, uniqueTag1);
    assert.equal(mentions.length, 1);
    assert.equal(mentions[0].username, userB.user.username);
  });

  it("creates post with hashtags, @mentions, and mediaTags (User B auto-approved, User C pending)", async () => {
    const res = await request("POST", "/api/v1/posts", {
      token: userA.token,
      body: {
        content: `Hello @${userB.user.username} launching #${uniqueTag1} on #${uniqueTag2}`,
        media: [{ url: "https://example.com/photo.jpg", type: "image" }],
        mediaTags: [
          {
            taggedUserId: userB.user._id.toString(),
            mediaIndex: 0,
            position: { x: 40, y: 60 },
          },
          {
            taggedUserId: userC.user._id.toString(),
            mediaIndex: 0,
            position: { x: 75, y: 30 },
          },
        ],
      },
    });
    assert.equal(res.status, 201);
    postId = res.data.post._id;
    createdPostIds.push(postId);

    // Check hashtag counts
    const h1 = await Hashtag.findOne({ tag: uniqueTag1 }).lean();
    const h2 = await Hashtag.findOne({ tag: uniqueTag2 }).lean();
    assert.equal(h1.postsCount, 1);
    assert.equal(h1.totalUsageCount, 1);
    assert.ok(h1.trendingScore > 0);
    assert.equal(h2.postsCount, 1);

    // Check MENTION notification for User B
    const mentionNotif = await Notification.findOne({
      recipientId: userB.user._id,
      actorId: userA.user._id,
      type: "MENTION",
      entityId: postId,
    }).lean();
    assert.ok(mentionNotif, "User B should receive MENTION notification");

    // Check MediaTag statuses
    const tagsRes = await request(
      "GET",
      `/api/v1/tags/target/Post/${postId}`,
      { token: userA.token }
    );
    assert.equal(tagsRes.status, 200);
    const tagB = tagsRes.data.tags.find(
      (t) => t.taggedUserId._id === userB.user._id.toString()
    );
    const tagC = tagsRes.data.tags.find(
      (t) => t.taggedUserId._id === userC.user._id.toString()
    );
    assert.equal(tagB.approvalStatus, "approved");
    assert.equal(tagC.approvalStatus, "pending");
    tagBId = tagB._id;
    tagCId = tagC._id;

    // Public/User B viewer should only see approved tagB, not pending tagC
    const publicTagsRes = await request(
      "GET",
      `/api/v1/tags/target/Post/${postId}`,
      { token: userB.token }
    );
    assert.equal(publicTagsRes.data.tags.length, 1);
    assert.equal(publicTagsRes.data.tags[0]._id, tagBId);
  });

  it("updates hashtag counts cleanly on post edit & delete and avoids duplicate mention notifications", async () => {
    const editRes = await request("PATCH", `/api/v1/posts/${postId}`, {
      token: userA.token,
      body: {
        content: `Updated @${userB.user.username} launching #${uniqueTag1} with #${uniqueTag3}`,
      },
    });
    assert.equal(editRes.status, 200);

    const h2 = await Hashtag.findOne({ tag: uniqueTag2 }).lean();
    const h3 = await Hashtag.findOne({ tag: uniqueTag3 }).lean();
    assert.equal(h2.postsCount, 0, "Removed hashtag should decrement to 0");
    assert.equal(h2.totalUsageCount, 0);
    assert.equal(h3.postsCount, 1, "Added hashtag should increment to 1");

    const mentionNotifCount = await Notification.countDocuments({
      recipientId: userB.user._id,
      actorId: userA.user._id,
      type: "MENTION",
      entityId: postId,
    });
    assert.equal(mentionNotifCount, 1, "Should not send duplicate mention notification on edit");
  });

  it("handles User C pending tag approval and User B profile visibility toggle", async () => {
    // Before approval: User C has 0 tagged media, User B has 1
    const cBefore = await request(
      "GET",
      `/api/v1/users/${userC.user._id}/tagged-media`,
      { token: userA.token }
    );
    assert.equal(cBefore.data.items.length, 0);

    const pendingRes = await request("GET", "/api/v1/tags/me/pending", {
      token: userC.token,
    });
    assert.equal(pendingRes.status, 200);
    assert.ok(pendingRes.data.tags.some((t) => t._id === tagCId));

    // User C approves tag
    const approveRes = await request(
      "PATCH",
      `/api/v1/tags/${tagCId}/approval`,
      { token: userC.token, body: { status: "approved" } }
    );
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.tag.approvalStatus, "approved");

    const cAfter = await request(
      "GET",
      `/api/v1/users/${userC.user._id}/tagged-media`,
      { token: userA.token }
    );
    assert.equal(cAfter.data.items.length, 1);

    // User B hides tag from profile
    const hideRes = await request(
      "PATCH",
      `/api/v1/tags/${tagBId}/profile-visibility`,
      { token: userB.token, body: { showOnProfile: false } }
    );
    assert.equal(hideRes.status, 200);

    const bAfter = await request(
      "GET",
      `/api/v1/users/${userB.user._id}/tagged-media`,
      { token: userA.token }
    );
    assert.equal(bAfter.data.items.length, 0);
  });

  it("enforces tagPrivacy ('none') and bidirectional Block restrictions", async () => {
    // User C sets tagPrivacy to 'none'
    const settingsRes = await request("PATCH", "/api/v1/users/me/tag-settings", {
      token: userC.token,
      body: { tagPrivacy: "none" },
    });
    assert.equal(settingsRes.status, 200);
    assert.equal(settingsRes.data.settings.tagPrivacy, "none");

    // Create a second post by User A
    const post2Res = await request("POST", "/api/v1/posts", {
      token: userA.token,
      body: {
        content: `Second post #${uniqueTag1}`,
        media: [{ url: "https://example.com/photo2.jpg", type: "image" }],
      },
    });
    assert.equal(post2Res.status, 201);
    const post2Id = post2Res.data.post._id;
    createdPostIds.push(post2Id);

    // Tagging User C fails with 403
    const tagCRes = await request(
      "POST",
      `/api/v1/tags/target/Post/${post2Id}`,
      {
        token: userA.token,
        body: { taggedUserId: userC.user._id.toString(), mediaIndex: 0 },
      }
    );
    assert.equal(tagCRes.status, 403);

    // Tagging blocked User D fails with 403
    const tagDRes = await request(
      "POST",
      `/api/v1/tags/target/Post/${post2Id}`,
      {
        token: userA.token,
        body: { taggedUserId: userD.user._id.toString(), mediaIndex: 0 },
      }
    );
    assert.equal(tagDRes.status, 403);

    // Mention autocomplete excludes blocked User D
    const acRes = await request(
      "GET",
      `/api/v1/mentions/autocomplete?q=${encodeURIComponent(userD.user.username)}`,
      { token: userA.token }
    );
    assert.equal(acRes.status, 200);
    assert.equal(
      acRes.data.users.some((u) => u._id === userD.user._id.toString()),
      false
    );

    // Blocked User D cannot see User A's posts in hashtag feed
    const dFeedRes = await request(
      "GET",
      `/api/v1/hashtags/${uniqueTag1}/posts?sort=recent`,
      { token: userD.token }
    );
    assert.equal(dFeedRes.status, 200);
    assert.equal(dFeedRes.data.items.length, 0);

    // User B sees both posts in hashtag feed, and deleting post2 decrements hashtag count
    const bFeedRes = await request(
      "GET",
      `/api/v1/hashtags/${uniqueTag1}/posts?sort=top`,
      { token: userB.token }
    );
    assert.equal(bFeedRes.data.items.length, 2);

    const delRes = await request("DELETE", `/api/v1/posts/${post2Id}`, {
      token: userA.token,
    });
    assert.equal(delRes.status, 200);
    const h1AfterDel = await Hashtag.findOne({ tag: uniqueTag1 }).lean();
    assert.equal(h1AfterDel.postsCount, 1);
  });
});
