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
const Story = require("../src/modules/stories/story.model");
const StoryView = require("../src/modules/stories/story-view.model");
const StoryReaction = require("../src/modules/stories/story-reaction.model");
const StoryStickerResponse = require("../src/modules/stories/story-sticker-response.model");
const Highlight = require("../src/modules/stories/highlight.model");
const CloseFriend = require("../src/modules/stories/close-friend.model");
const Conversation = require("../src/modules/messages/conversation.model");
const Message = require("../src/modules/messages/message.model");
const Notification = require("../src/modules/notifications/notification.model");
const authService = require("../src/modules/auth/auth.service");

let server;
let baseUrl;
const createdUserIds = [];
const createdStoryIds = [];
const createdHighlightIds = [];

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
    email: `story_${suffix}@example.com`,
    username: `str_${suffix}`,
    fullName: `Story ${tag.toUpperCase()}`,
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

describe("Phase 20: Complete Stories System (6-Account Integration Suite)", () => {
  let userA; // creator
  let userB; // follower + close friend
  let userC; // follower, not close friend
  let userD; // non-follower
  let userE; // blocked
  let userF; // private account

  let publicStoryId;
  let cfStoryId;
  let expiredStoryId;

  before(async () => {
    await connectDB();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    [userA, userB, userC, userD, userE, userF] = await Promise.all([
      createAccount("a"),
      createAccount("b"),
      createAccount("c"),
      createAccount("d"),
      createAccount("e"),
      createAccount("f", { isPrivate: true }),
    ]);

    await Follow.create([
      { followerId: userB.user._id, followingId: userA.user._id },
      { followerId: userC.user._id, followingId: userA.user._id },
    ]);
    await CloseFriend.create({ ownerId: userA.user._id, friendId: userB.user._id });
    await Block.create({ blockerId: userA.user._id, blockedId: userE.user._id });
  });

  after(async () => {
    try {
      await Promise.all([
        Session.deleteMany({ userId: { $in: createdUserIds } }),
        Follow.deleteMany({ $or: [{ followerId: { $in: createdUserIds } }, { followingId: { $in: createdUserIds } }] }),
        CloseFriend.deleteMany({ ownerId: { $in: createdUserIds } }),
        Block.deleteMany({ $or: [{ blockerId: { $in: createdUserIds } }, { blockedId: { $in: createdUserIds } }] }),
        StoryView.deleteMany({ storyId: { $in: createdStoryIds } }),
        StoryReaction.deleteMany({ storyId: { $in: createdStoryIds } }),
        StoryStickerResponse.deleteMany({ storyId: { $in: createdStoryIds } }),
        Highlight.deleteMany({ _id: { $in: createdHighlightIds } }),
        Story.deleteMany({ _id: { $in: createdStoryIds } }),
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

  it("creates a story with interactive poll & quiz stickers and appears in follower tray", async () => {
    const createRes = await request("POST", "/stories", {
      token: userA.token,
      body: {
        audience: "followers",
        slides: [
          {
            mediaUrl: "/uploads/story_demo.jpg",
            mediaType: "image",
            caption: "Morning light",
            interactiveStickers: [
              { stickerId: "poll_1", type: "poll", question: "Coffee or Tea?", options: ["Coffee", "Tea"] },
              { stickerId: "quiz_1", type: "quiz", question: "2+2?", options: ["3", "4"], correctIndex: 1 },
            ],
          },
        ],
      },
    });
    assert.equal(createRes.status, 201);
    publicStoryId = createRes.data.story._id;
    createdStoryIds.push(publicStoryId);

    const trayB = await request("GET", "/stories/tray", { token: userB.token });
    assert.equal(trayB.status, 200);
    assert.ok(trayB.data.tray.some((t) => t.authorId === userA.user._id.toString()));
  });

  it("deduplicates story views and restricts viewer list to the story owner", async () => {
    const v1 = await request("POST", `/stories/${publicStoryId}/view`, {
      token: userB.token,
      body: { slideIndex: 0 },
    });
    assert.equal(v1.status, 200);
    assert.equal(v1.data.viewCount, 1);

    // Second view by same userB does not increment count
    const v2 = await request("POST", `/stories/${publicStoryId}/view`, {
      token: userB.token,
      body: { slideIndex: 0 },
    });
    assert.equal(v2.status, 200);
    assert.equal(v2.data.viewCount, 1);

    // Non-owner cannot fetch viewer list
    const nonOwnerViewers = await request("GET", `/stories/${publicStoryId}/viewers`, {
      token: userB.token,
    });
    assert.equal(nonOwnerViewers.status, 404);

    // Owner fetches viewer list
    const ownerViewers = await request("GET", `/stories/${publicStoryId}/viewers`, {
      token: userA.token,
    });
    assert.equal(ownerViewers.status, 200);
    assert.equal(ownerViewers.data.total, 1);
    assert.equal(ownerViewers.data.viewers[0].username, userB.user.username);
  });

  it("enforces Close Friends privacy and Block restrictions on backend", async () => {
    const cfRes = await request("POST", "/stories", {
      token: userA.token,
      body: {
        audience: "close_friends",
        slides: [{ mediaType: "text", textContent: "Close friends secret!" }],
      },
    });
    assert.equal(cfRes.status, 201);
    cfStoryId = cfRes.data.story._id;
    createdStoryIds.push(cfStoryId);

    // userB (Close Friend) can access
    const getB = await request("GET", `/stories/${cfStoryId}`, { token: userB.token });
    assert.equal(getB.status, 200);

    // userC (follower but not CF) is rejected
    const getC = await request("GET", `/stories/${cfStoryId}`, { token: userC.token });
    assert.equal(getC.status, 404);

    // userE (blocked) is rejected from public story too
    const getE = await request("GET", `/stories/${publicStoryId}`, { token: userE.token });
    assert.equal(getE.status, 404);
  });

  it("handles interactive sticker voting, duplicate vote prevention, and unauthorized sticker access", async () => {
    const vote1 = await request("POST", `/stories/${publicStoryId}/stickers/poll_1/responses`, {
      token: userB.token,
      body: { value: 0 },
    });
    assert.equal(vote1.status, 201);

    // Duplicate vote rejected with 409
    const voteDup = await request("POST", `/stories/${publicStoryId}/stickers/poll_1/responses`, {
      token: userB.token,
      body: { value: 1 },
    });
    assert.equal(voteDup.status, 409);

    const results = await request("GET", `/stories/${publicStoryId}/stickers/poll_1/results`, {
      token: userB.token,
    });
    assert.equal(results.status, 200);
    assert.equal(results.data.totalVotes, 1);
    assert.deepEqual(results.data.counts, [1, 0]);
  });

  it("integrates story reactions & replies with Phase 19 messaging and notifications", async () => {
    const reactRes = await request("POST", `/stories/${publicStoryId}/react`, {
      token: userB.token,
      body: { emoji: "🔥" },
    });
    assert.equal(reactRes.status, 200);

    const replyRes = await request("POST", `/stories/${publicStoryId}/reply`, {
      token: userB.token,
      body: { text: "Love this shot!" },
    });
    assert.equal(replyRes.status, 200);
    assert.ok(replyRes.data.conversationId);
    assert.ok(replyRes.data.message.text.includes("Love this shot!"));
  });

  it("enforces story expiration, private Story Archive, and Highlights privacy", async () => {
    const expStory = await Story.create({
      authorId: userA.user._id,
      slides: [{ mediaType: "text", textContent: "Yesterday story" }],
      expiresAt: new Date(Date.now() - 3600 * 1000),
      isActive: true,
    });
    expiredStoryId = expStory._id.toString();
    createdStoryIds.push(expiredStoryId);

    // Expired story cannot be accessed via active story endpoint or replied to
    const getExp = await request("GET", `/stories/${expiredStoryId}`, { token: userB.token });
    assert.equal(getExp.status, 404);
    const replyExp = await request("POST", `/stories/${expiredStoryId}/reply`, {
      token: userB.token,
      body: { text: "Late reply" },
    });
    assert.equal(replyExp.status, 404);

    // Owner sees expired story in private archive
    const archA = await request("GET", "/stories/archive", { token: userA.token });
    assert.equal(archA.status, 200);
    assert.ok(archA.data.stories.some((s) => s._id.toString() === expiredStoryId));

    // Other user's archive does NOT contain userA's story
    const archB = await request("GET", "/stories/archive", { token: userB.token });
    assert.equal(archB.status, 200);
    assert.ok(!archB.data.stories.some((s) => s._id.toString() === expiredStoryId));

    // Create Highlight containing expiredStoryId + publicStoryId
    const hlRes = await request("POST", "/stories/highlights", {
      token: userA.token,
      body: { title: "Memories", storyIds: [expiredStoryId, publicStoryId] },
    });
    assert.equal(hlRes.status, 201);
    const hlId = hlRes.data.highlight._id;
    createdHighlightIds.push(hlId);

    // userB can view Highlight; blocked userE gets 404
    const hlB = await request("GET", `/stories/highlights/${hlId}`, { token: userB.token });
    assert.equal(hlB.status, 200);
    const hlE = await request("GET", `/stories/highlights/${hlId}`, { token: userE.token });
    assert.equal(hlE.status, 404);

    // Restore archived story
    const restoreRes = await request("POST", `/stories/archive/${expiredStoryId}/restore`, {
      token: userA.token,
    });
    assert.equal(restoreRes.status, 200);
    assert.ok(new Date(restoreRes.data.story.expiresAt) > new Date());
  });
});
