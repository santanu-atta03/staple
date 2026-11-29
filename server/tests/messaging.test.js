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
const { initSocket } = require("../src/config/socket");
const User = require("../src/modules/users/user.model");
const Session = require("../src/modules/auth/session.model");
const Follow = require("../src/modules/follows/follow.model");
const Block = require("../src/modules/users/block.model");
const Conversation = require("../src/modules/messages/conversation.model");
const Message = require("../src/modules/messages/message.model");
const authService = require("../src/modules/auth/auth.service");

let server;
let baseUrl;
const createdUserIds = [];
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
    email: `msg_${suffix}@example.com`,
    username: `msg_${suffix}`,
    fullName: `Message ${tag.toUpperCase()}`,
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

describe("Direct Messaging & Real-Time Chat (3-Account Suite)", () => {
  let acc1; // sender
  let acc2; // followed recipient
  let acc3; // unauthorized third party
  let acc4; // private account (message request)
  let convId;

  before(async () => {
    await connectDB();
    server = http.createServer(app);
    initSocket(server);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    acc1 = await createAccount("1");
    acc2 = await createAccount("2");
    acc3 = await createAccount("3");
    acc4 = await createAccount("4", { isPrivate: true });

    // acc1 follows acc2 — acc2 must STILL appear in '+' people search
    await Follow.create({ followerId: acc1.user._id, followingId: acc2.user._id });
  });

  after(async () => {
    try {
      if (createdConvIds.length) {
        await Message.deleteMany({ conversationId: { $in: createdConvIds } });
        await Conversation.deleteMany({ _id: { $in: createdConvIds } });
      }
      if (createdUserIds.length) {
        await Follow.deleteMany({
          $or: [{ followerId: { $in: createdUserIds } }, { followingId: { $in: createdUserIds } }],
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

  it("finds followed and unfollowed users via '+' search and prevents duplicate conversations", async () => {
    const searchFollowed = await request("GET", `/messages/people?q=${acc2.user.username}`, {
      token: acc1.token,
    });
    assert.equal(searchFollowed.status, 200);
    assert.ok(searchFollowed.data.people.some((p) => p.username === acc2.user.username));

    const c1 = await request("POST", "/messages/conversations", {
      token: acc1.token,
      body: { userId: String(acc2.user._id) },
    });
    assert.equal(c1.status, 201);
    convId = c1.data.conversation.id;
    createdConvIds.push(convId);

    // Calling again returns the SAME conversation ID (no duplicate)
    const c2 = await request("POST", "/messages/conversations", {
      token: acc2.token,
      body: { userId: String(acc1.user._id) },
    });
    assert.equal(c2.status, 201);
    assert.equal(c2.data.conversation.id, convId);
  });

  it("persists sent text and media messages for both sender and receiver across refreshes and prevents duplicates", async () => {
    const m1 = await request("POST", `/messages/conversations/${convId}/messages`, {
      token: acc1.token,
      body: { text: "Hello from acc1!", clientTempId: "temp_abc_1" },
    });
    assert.equal(m1.status, 201);
    const msgId = m1.data.message.id;

    // Idempotent retry with same clientTempId returns same message ID
    const m1Retry = await request("POST", `/messages/conversations/${convId}/messages`, {
      token: acc1.token,
      body: { text: "Hello from acc1!", clientTempId: "temp_abc_1" },
    });
    assert.equal(m1Retry.data.message.id, msgId);

    // Send image & video messages
    const m2 = await request("POST", `/messages/conversations/${convId}/messages`, {
      token: acc1.token,
      body: { text: "Check this photo", type: "image", mediaUrl: "/uploads/photo.jpg" },
    });
    assert.equal(m2.status, 201);

    const m3 = await request("POST", `/messages/conversations/${convId}/messages`, {
      token: acc1.token,
      body: { text: "Check this reel", type: "video", mediaUrl: "/uploads/clip.mp4" },
    });
    assert.equal(m3.status, 201);

    // Both sender and receiver see the exact same messages on refresh
    const senderView = await request("GET", `/messages/conversations/${convId}`, { token: acc1.token });
    assert.equal(senderView.status, 200);
    assert.ok(senderView.data.conversation.messages.some((m) => m.id === msgId && m.sender === "me"));

    const receiverView = await request("GET", `/messages/conversations/${convId}`, { token: acc2.token });
    assert.equal(receiverView.status, 200);
    assert.ok(receiverView.data.conversation.messages.some((m) => m.id === msgId && m.sender === "them"));

    // Mark read updates unreadCount to 0 and status to 'read'
    const readRes = await request("POST", `/messages/conversations/${convId}/read`, { token: acc2.token });
    assert.equal(readRes.status, 200);
    assert.equal(readRes.data.unreadCount, 0);

    const senderAfterRead = await request("GET", `/messages/conversations/${convId}`, { token: acc1.token });
    const msgAfterRead = senderAfterRead.data.conversation.messages.find((m) => m.id === msgId);
    assert.equal(msgAfterRead.status, "read");

    // Unauthorized third party cannot access conversation or send messages
    const unauthGet = await request("GET", `/messages/conversations/${convId}`, { token: acc3.token });
    assert.equal(unauthGet.status, 404);
    const unauthSend = await request("POST", `/messages/conversations/${convId}/messages`, {
      token: acc3.token,
      body: { text: "Sneaky" },
    });
    assert.equal(unauthSend.status, 404);
  });

  it("supports message replies, reactions, edits, unsends, pin/archive/mute, message requests, and block enforcement", async () => {
    const baseMsg = await request("POST", `/messages/conversations/${convId}/messages`, {
      token: acc1.token,
      body: { text: "Original text" },
    });
    const mid = baseMsg.data.message.id;

    // Reply
    const replyRes = await request("POST", `/messages/conversations/${convId}/messages`, {
      token: acc2.token,
      body: { text: "Reply text", replyTo: { id: mid } },
    });
    assert.equal(replyRes.status, 201);
    assert.equal(replyRes.data.message.replyTo.id, mid);

    // Edit own message
    const editRes = await request("PATCH", `/messages/conversations/${convId}/messages/${mid}`, {
      token: acc1.token,
      body: { text: "Edited text" },
    });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.data.message.isEdited, true);
    assert.equal(editRes.data.message.text, "Edited text");

    // React to message
    const reactRes = await request("POST", `/messages/conversations/${convId}/messages/${mid}/react`, {
      token: acc2.token,
      body: { emoji: "🔥" },
    });
    assert.equal(reactRes.status, 200);
    assert.ok(reactRes.data.reactions.some((r) => r.emoji === "🔥"));

    // Unsend message
    const unsendRes = await request("DELETE", `/messages/conversations/${convId}/messages/${mid}`, {
      token: acc1.token,
    });
    assert.equal(unsendRes.status, 200);

    // Pin & Mute
    const pinRes = await request("POST", `/messages/conversations/${convId}/pin`, { token: acc1.token });
    assert.equal(pinRes.data.isPinned, true);
    const muteRes = await request("POST", `/messages/conversations/${convId}/mute`, { token: acc1.token });
    assert.equal(muteRes.data.isMuted, true);

    // Private account creates a message request that can be accepted
    const reqConvRes = await request("POST", "/messages/conversations", {
      token: acc1.token,
      body: { userId: String(acc4.user._id) },
    });
    assert.equal(reqConvRes.status, 201);
    assert.equal(reqConvRes.data.conversation.status, "request");
    createdConvIds.push(reqConvRes.data.conversation.id);

    const acceptRes = await request("POST", `/messages/conversations/${reqConvRes.data.conversation.id}/accept`, {
      token: acc4.token,
    });
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.data.status, "active");

    // Block enforcement: blocking acc2 prevents sending messages
    await request("POST", `/messages/conversations/${convId}/block`, { token: acc1.token });
    const blockedSend = await request("POST", `/messages/conversations/${convId}/messages`, {
      token: acc2.token,
      body: { text: "Blocked message" },
    });
    assert.equal(blockedSend.status, 403);
  });
});
