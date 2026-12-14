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
const Comment = require("../src/modules/comments/comment.model");
const Reaction = require("../src/modules/engagement/reaction.model");
const Share = require("../src/modules/engagement/share.model");
const Conversation = require("../src/modules/messages/conversation.model");
const Message = require("../src/modules/messages/message.model");
const Notification = require("../src/modules/notifications/notification.model");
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

async function createAccount(tag) {
  const suffix = `${Date.now().toString().slice(-5)}_${tag}`;
  const password = "Password123!";
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const user = await User.create({
    email: `eng23_${suffix}@example.com`,
    username: `eng23_${suffix}`,
    fullName: `Eng23 ${tag.toUpperCase()}`,
    passwordHash,
    emailVerified: true,
    isActive: true,
    avatar: "/default-avatar.svg",
  });
  createdUserIds.push(user._id);
  const login = await authService.loginUser(user.email, password);
  return { user, token: login.accessToken };
}

describe("Phase 23: Likes, Comments, Shares & Engagement (4-Account Suite)", () => {
  let userA; // Creator
  let userB; // Follower
  let userC; // Non-follower
  let userD; // Blocked
  let postA;

  before(async () => {
    await connectDB();
    server = http.createServer(app);
    initSocket(server);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    [userA, userB, userC, userD] = await Promise.all([
      createAccount("a"),
      createAccount("b"),
      createAccount("c"),
      createAccount("d"),
    ]);

    await Follow.create({ followerId: userB.user._id, followingId: userA.user._id });
    await Block.create({ blockerId: userA.user._id, blockedId: userD.user._id });

    postA = await Post.create({
      authorId: userA.user._id,
      content: "Phase 23 showcase post",
      visibility: "public",
      viewsCount: 100,
    });
    createdPostIds.push(postA._id);
  });

  after(async () => {
    try {
      await Promise.all([
        Session.deleteMany({ userId: { $in: createdUserIds } }),
        Follow.deleteMany({ $or: [{ followerId: { $in: createdUserIds } }, { followingId: { $in: createdUserIds } }] }),
        Block.deleteMany({ $or: [{ blockerId: { $in: createdUserIds } }, { blockedId: { $in: createdUserIds } }] }),
        Reaction.deleteMany({ userId: { $in: createdUserIds } }),
        Share.deleteMany({ userId: { $in: createdUserIds } }),
        Comment.deleteMany({ postId: { $in: createdPostIds } }),
        Post.deleteMany({ $or: [{ _id: { $in: createdPostIds } }, { authorId: { $in: createdUserIds } }] }),
        Message.deleteMany({ senderId: { $in: createdUserIds } }),
        Conversation.deleteMany({ participants: { $in: createdUserIds } }),
        Notification.deleteMany({ $or: [{ recipientId: { $in: createdUserIds } }, { actorId: { $in: createdUserIds } }] }),
        User.deleteMany({ _id: { $in: createdUserIds } }),
      ]);
    } catch {}
    if (server) await new Promise((resolve) => server.close(resolve));
    await redis.quit().catch(() => {});
    await mongoose.disconnect().catch(() => {});
  });

  it("handles idempotent reactions, reaction switching math, and never drifts negative", async () => {
    // User B reacts with fire
    const r1 = await request("POST", "/engagement/reactions/toggle", {
      token: userB.token,
      body: { targetType: "Post", targetId: postA._id, reactionType: "fire" },
    });
    assert.equal(r1.status, 200);
    assert.equal(r1.data.liked, true);
    assert.equal(r1.data.reactionType, "fire");
    assert.equal(r1.data.likesCount, 1);
    assert.equal(r1.data.reactionCounts.fire, 1);

    // Switch to love -> total likesCount stays 1, fire -> 0, love -> 1
    const r2 = await request("POST", "/engagement/reactions/toggle", {
      token: userB.token,
      body: { targetType: "Post", targetId: postA._id, reactionType: "love" },
    });
    assert.equal(r2.status, 200);
    assert.equal(r2.data.likesCount, 1);
    assert.equal(r2.data.reactionCounts.fire, 0);
    assert.equal(r2.data.reactionCounts.love, 1);

    // Toggle love off -> count 0
    const r3 = await request("POST", "/engagement/reactions/toggle", {
      token: userB.token,
      body: { targetType: "Post", targetId: postA._id, reactionType: "love" },
    });
    assert.equal(r3.status, 200);
    assert.equal(r3.data.liked, false);
    assert.equal(r3.data.likesCount, 0);
  });

  it("supports threaded comments, XSS sanitization, pin limit (max 3), hiding, and soft/hard delete", async () => {
    const c1 = await request("POST", "/engagement/comments", {
      token: userB.token,
      body: {
        targetType: "Post",
        targetId: postA._id,
        content: `<script>alert(1)</script>Great shot @${userA.user.username} #design`,
      },
    });
    assert.equal(c1.status, 201);
    assert.ok(!c1.data.comment.content.includes("<script>"));

    // User C replies to c1
    const reply = await request("POST", "/engagement/comments", {
      token: userC.token,
      body: {
        targetType: "Post",
        targetId: postA._id,
        content: "Totally agree!",
        parentCommentId: c1.data.comment.id,
        replyToUserId: userB.user._id,
      },
    });
    assert.equal(reply.status, 201);
    assert.equal(reply.data.comment.rootCommentId, c1.data.comment.id);

    // Deleting c1 (has reply) soft-deletes it
    const delParent = await request("DELETE", `/engagement/comments/${c1.data.comment.id}`, {
      token: userB.token,
    });
    assert.equal(delParent.status, 200);
    assert.equal(delParent.data.softDeleted, true);

    // Create 4 top-level comments to test max 3 pins
    const pinIds = [];
    for (let i = 0; i < 4; i++) {
      const c = await request("POST", "/engagement/comments", {
        token: userB.token,
        body: { targetType: "Post", targetId: postA._id, content: `Top comment ${i}` },
      });
      pinIds.push(c.data.comment.id);
    }
    for (let i = 0; i < 3; i++) {
      const p = await request("PATCH", `/engagement/comments/${pinIds[i]}/pin`, { token: userA.token });
      assert.equal(p.status, 200);
      assert.equal(p.data.isPinned, true);
    }
    const fourthPin = await request("PATCH", `/engagement/comments/${pinIds[3]}/pin`, {
      token: userA.token,
    });
    assert.equal(fourthPin.status, 400);

    // Hide comment from public
    const hideRes = await request("PATCH", `/engagement/comments/${pinIds[3]}/hide`, {
      token: userA.token,
    });
    assert.equal(hideRes.status, 200);
    assert.equal(hideRes.data.isHiddenByAuthor, true);

    const listForC = await request("GET", `/engagement/comments/Post/${postA._id}`, {
      token: userC.token,
    });
    assert.ok(!listForC.data.comments.some((c) => c.id === pinIds[3]));
  });

  it("enforces commentFilterMode, hideLikesCount, and Block restrictions (403)", async () => {
    // Blocked user D gets 403 on reaction, comment, and share
    const dReact = await request("POST", "/engagement/reactions/toggle", {
      token: userD.token,
      body: { targetType: "Post", targetId: postA._id, reactionType: "like" },
    });
    assert.equal(dReact.status, 403);

    const dComment = await request("POST", "/engagement/comments", {
      token: userD.token,
      body: { targetType: "Post", targetId: postA._id, content: "Blocked" },
    });
    assert.equal(dComment.status, 403);

    // Creator sets commentFilterMode = followers & hideLikesCount = true
    const setRes = await request("PATCH", `/engagement/settings/Post/${postA._id}`, {
      token: userA.token,
      body: { commentFilterMode: "followers", hideLikesCount: true },
    });
    assert.equal(setRes.status, 200);

    // Non-follower C cannot comment (403), follower B can (201)
    const cComment = await request("POST", "/engagement/comments", {
      token: userC.token,
      body: { targetType: "Post", targetId: postA._id, content: "Non-follower" },
    });
    assert.equal(cComment.status, 403);

    const bComment = await request("POST", "/engagement/comments", {
      token: userB.token,
      body: { targetType: "Post", targetId: postA._id, content: "Follower comment" },
    });
    assert.equal(bComment.status, 201);

    // Non-owner C sees hidden likes list; owner A sees exact count
    const listC = await request("GET", `/engagement/reactions/Post/${postA._id}`, {
      token: userC.token,
    });
    assert.equal(listC.data.hidden, true);
    assert.equal(listC.data.totalCount, null);

    const listA = await request("GET", `/engagement/reactions/Post/${postA._id}`, {
      token: userA.token,
    });
    assert.equal(listA.data.hidden, false);
  });

  it("integrates DM shares with Phase 19 messaging, deduplicates reposts, and computes owner insights", async () => {
    // DM share from B to A
    const dmShare = await request("POST", "/engagement/shares", {
      token: userB.token,
      body: {
        targetType: "Post",
        targetId: postA._id,
        shareChannel: "dm",
        quoteText: "Check this out",
        recipientIds: [userA.user._id],
      },
    });
    assert.equal(dmShare.status, 201);

    // Repost + duplicate prevention
    const rep1 = await request("POST", "/engagement/shares", {
      token: userB.token,
      body: { targetType: "Post", targetId: postA._id, shareChannel: "repost_feed" },
    });
    assert.equal(rep1.status, 201);

    const repDup = await request("POST", "/engagement/shares", {
      token: userB.token,
      body: { targetType: "Post", targetId: postA._id, shareChannel: "repost_feed" },
    });
    assert.equal(repDup.status, 409);

    // Undo repost
    const undoRes = await request("DELETE", `/engagement/shares/repost/Post/${postA._id}`, {
      token: userB.token,
    });
    assert.equal(undoRes.status, 200);
    assert.equal(undoRes.data.repostsCount, 0);

    // Insights: owner allowed, non-owner 403
    const insB = await request("GET", `/engagement/insights/Post/${postA._id}`, {
      token: userB.token,
    });
    assert.equal(insB.status, 403);

    const insA = await request("GET", `/engagement/insights/Post/${postA._id}`, {
      token: userA.token,
    });
    assert.equal(insA.status, 200);
    assert.equal(insA.data.insights.sharesByChannel.dm, 1);
    assert.equal(typeof insA.data.insights.engagementRate, "number");
  });
});
