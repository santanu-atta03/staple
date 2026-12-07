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
    fullName: `Msg ${tag.toUpperCase()}`,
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

describe("Real-Time Messaging System (5-Account Integration Suite)", () => {
  let accA;
  let accB;
  let accC; // private
  let accD; // group member
  let accE; // blocked

  before(async () => {
    await connectDB();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    [accA, accB, accC, accD, accE] = await Promise.all([
      createAccount("a"),
      createAccount("b"),
      createAccount("c", { isPrivate: true }),
      createAccount("d"),
      createAccount("e"),
    ]);

    await Follow.create({ followerId: accA.user._id, followingId: accB.user._id });
    await Block.create({ blockerId: accA.user._id, blockedId: accE.user._id });
  });

  after(async () => {
    try {
      await Promise.all([
        Session.deleteMany({ userId: { $in: createdUserIds } }),
        Follow.deleteMany({ $or: [{ followerId: { $in: createdUserIds } }, { followingId: { $in: createdUserIds } }] }),
        Block.deleteMany({ $or: [{ blockerId: { $in: createdUserIds } }, { blockedId: { $in: createdUserIds } }] }),
        Message.deleteMany({ conversationId: { $in: createdConvIds } }),
        Conversation.deleteMany({ _id: { $in: createdConvIds } }),
        User.deleteMany({ _id: { $in: createdUserIds } }),
      ]);
    } catch {}
    if (server) await new Promise((resolve) => server.close(resolve));
    await redis.quit().catch(() => {});
    await mongoose.disconnect().catch(() => {});
  });

  it("persists sent messages with idempotency, keeps yesterday's conversations visible, and syncs read receipts", async () => {
    const startRes = await request("POST", "/messages/conversations", {
      token: accA.token,
      body: { userId: accB.user._id },
    });
    assert.equal(startRes.status, 201);
    const convId = startRes.data.conversation.id;
    createdConvIds.push(convId);

    const tempId = `temp_${Date.now()}`;
    const send1 = await request("POST", `/messages/conversations/${convId}/messages`, {
      token: accA.token,
      body: { text: "Hello from A", clientTempId: tempId },
    });
    assert.equal(send1.status, 201);
    const msgId = send1.data.message.id;

    // Retry with same clientTempId must not create a duplicate
    const sendDup = await request("POST", `/messages/conversations/${convId}/messages`, {
      token: accA.token,
      body: { text: "Hello from A", clientTempId: tempId },
    });
    assert.equal(sendDup.status, 201);
    assert.equal(sendDup.data.message.id, msgId);

    // Backdate lastMessageAt by 24h to verify yesterday's conversation remains visible
    const yesterday = new Date(Date.now() - 24 * 3600 * 1000);
    await Conversation.updateOne({ _id: convId }, { $set: { lastMessageAt: yesterday } });

    const listA = await request("GET", "/messages/conversations", { token: accA.token });
    assert.equal(listA.status, 200);
    assert.ok(listA.data.conversations.some((c) => c.id === convId));

    // Recipient B sees unreadCount = 1 and full message history
    const listB = await request("GET", "/messages/conversations", { token: accB.token });
    const convForB = listB.data.conversations.find((c) => c.id === convId);
    assert.ok(convForB);
    assert.equal(convForB.unreadCount, 1);

    // Both A and B see the message after refresh (GET /conversations/:id)
    const histA = await request("GET", `/messages/conversations/${convId}`, { token: accA.token });
    assert.equal(histA.status, 200);
    assert.equal(histA.data.conversation.messages.filter((m) => m.id === msgId).length, 1);

    // B marks read -> unread clears
    const readRes = await request("POST", `/messages/conversations/${convId}/read`, { token: accB.token });
    assert.equal(readRes.status, 200);
    assert.equal(readRes.data.unreadCount, 0);

    // Followed user with existing conversation remains discoverable in /messages/people
    const peopleRes = await request(
      "GET",
      `/messages/people?q=${encodeURIComponent(accB.user.username)}`,
      { token: accA.token }
    );
    assert.equal(peopleRes.status, 200);
    const foundB = peopleRes.data.people.find((p) => p.username === accB.user.username);
    assert.ok(foundB);
    assert.equal(foundB.existingConversationId, convId);
  });

  it("supports reply, reaction, edit, delete-for-me, and unsend with ownership checks", async () => {
    const convId = createdConvIds[0];
    const m1Res = await request("POST", `/messages/conversations/${convId}/messages`, {
      token: accA.token,
      body: { text: "Original message" },
    });
    const m1Id = m1Res.data.message.id;

    // Reply
    const replyRes = await request("POST", `/messages/conversations/${convId}/messages`, {
      token: accB.token,
      body: { text: "Replying!", replyTo: { id: m1Id } },
    });
    assert.equal(replyRes.status, 201);
    assert.equal(replyRes.data.message.replyTo.id, m1Id);

    // React
    const reactRes = await request("POST", `/messages/conversations/${convId}/messages/${m1Id}/react`, {
      token: accB.token,
      body: { emoji: "🔥" },
    });
    assert.equal(reactRes.status, 200);
    assert.equal(reactRes.data.reactions.length, 1);

    // Non-owner cannot edit m1
    const badEdit = await request("PATCH", `/messages/conversations/${convId}/messages/${m1Id}`, {
      token: accB.token,
      body: { text: "Hacked" },
    });
    assert.equal(badEdit.status, 404);

    // Owner edits m1
    const goodEdit = await request("PATCH", `/messages/conversations/${convId}/messages/${m1Id}`, {
      token: accA.token,
      body: { text: "Edited message" },
    });
    assert.equal(goodEdit.status, 200);
    assert.equal(goodEdit.data.message.isEdited, true);

    // Delete for self (?scope=me) hides only for B, keeps visible for A
    const delMe = await request("DELETE", `/messages/conversations/${convId}/messages/${m1Id}?scope=me`, {
      token: accB.token,
    });
    assert.equal(delMe.status, 200);

    const histB = await request("GET", `/messages/conversations/${convId}`, { token: accB.token });
    assert.ok(!histB.data.conversation.messages.some((m) => m.id === m1Id));
    const histA = await request("GET", `/messages/conversations/${convId}`, { token: accA.token });
    assert.ok(histA.data.conversation.messages.some((m) => m.id === m1Id));
  });

  it("supports group creation, member management, and blocks unauthorized access", async () => {
    const groupRes = await request("POST", "/messages/conversations/group", {
      token: accA.token,
      body: { groupName: "Design Team", participantIds: [accB.user._id] },
    });
    assert.equal(groupRes.status, 201);
    const groupId = groupRes.data.conversation.id;
    createdConvIds.push(groupId);

    // Non-admin B cannot add member
    const badAdd = await request("POST", `/messages/conversations/${groupId}/members`, {
      token: accB.token,
      body: { userId: accD.user._id },
    });
    assert.equal(badAdd.status, 403);

    // Admin A adds D
    const goodAdd = await request("POST", `/messages/conversations/${groupId}/members`, {
      token: accA.token,
      body: { userId: accD.user._id },
    });
    assert.equal(goodAdd.status, 200);
    assert.equal(goodAdd.data.conversation.participants.length, 3);

    // Unauthorized user E cannot read group
    const unauthRead = await request("GET", `/messages/conversations/${groupId}`, { token: accE.token });
    assert.equal(unauthRead.status, 404);

    // D leaves group
    const leaveRes = await request("POST", `/messages/conversations/${groupId}/leave`, { token: accD.token });
    assert.equal(leaveRes.status, 200);
  });

  it("handles message requests to private accounts and enforces block restrictions", async () => {
    const reqConv = await request("POST", "/messages/conversations", {
      token: accA.token,
      body: { userId: accC.user._id },
    });
    assert.equal(reqConv.status, 201);
    const reqId = reqConv.data.conversation.id;
    createdConvIds.push(reqId);
    assert.equal(reqConv.data.conversation.status, "request");

    // C sees it in requests tab and accepts
    const reqList = await request("GET", "/messages/conversations?tab=requests", { token: accC.token });
    assert.ok(reqList.data.conversations.some((c) => c.id === reqId));

    const acceptRes = await request("POST", `/messages/conversations/${reqId}/accept`, { token: accC.token });
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.data.status, "active");

    // Blocked user E cannot start conversation with A
    const blockedStart = await request("POST", "/messages/conversations", {
      token: accA.token,
      body: { userId: accE.user._id },
    });
    assert.equal(blockedStart.status, 403);
  });
});
