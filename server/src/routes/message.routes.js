const express = require("express");
const router = express.Router();
const mongoose = require("mongoose");
const store = require("../config/store");
const { getIO } = require("../config/socket");
const authenticate = require("../middleware/auth.middleware");
const rateLimit = require("../middleware/rateLimit.middleware");
const User = require("../modules/users/user.model");
const Block = require("../modules/users/block.model");
const Conversation = require("../modules/messages/conversation.model");
const messageService = require("../modules/messages/message.service");
const searchService = require("../modules/search/search.service");

router.use(authenticate);

// GET Notes
router.get("/notes", (req, res) => {
  const userId = req.user.id;
  const notes = store.getNotes(userId);
  res.json({ success: true, notes });
});

// POST Update User Note
router.post("/notes", (req, res) => {
  const userId = req.user.id;
  const { note } = req.body;
  const notes = store.updateUserNote(userId, note);
  try {
    const io = getIO();
    if (io) {
      io.to(`user:${userId}`).emit("notes:updated", { userId, notes });
      io.emit("notes:updated", { userId });
    }
  } catch {}
  res.json({ success: true, notes });
});

// DELETE User Note
router.delete("/notes", (req, res) => {
  const userId = req.user.id;
  const notes = store.deleteUserNote(userId);
  try {
    const io = getIO();
    if (io) {
      io.to(`user:${userId}`).emit("notes:updated", { userId, notes });
      io.emit("notes:updated", { userId });
    }
  } catch {}
  res.json({ success: true, notes });
});

// POST Reply to Note (creates/uses MongoDB conversation)
router.post("/notes/:id/reply", async (req, res, next) => {
  try {
    const { id } = req.params;
    const { text } = req.body;
    const userId = req.user.id;
    if (!text || !text.trim()) {
      return res.status(400).json({ success: false, message: "Reply text is required" });
    }

    let targetConvId = id;
    if (!mongoose.isValidObjectId(id) || !(await Conversation.exists({ _id: id, participants: userId }))) {
      const conv = await messageService.getOrCreateDirectConversation(userId, id);
      targetConvId = conv.id;
    }

    const result = await messageService.sendMessage(targetConvId, userId, {
      text: `Replying to note: "${text.trim()}"`,
    });
    res.json({ success: true, message: result.message, conversationId: targetConvId });
  } catch (err) {
    next(err);
  }
});

// GET People for '+' New Message modal (includes followed users, shows existing conversation status, enforces allowMessagesFrom)
router.get("/people", async (req, res, next) => {
  try {
    const query = String(req.query.q || "").trim();
    const viewerId = req.user.id;
    const Follow = require("../modules/follows/follow.model");

    const [{ people }, existingConvs, followersOfViewer] = await Promise.all([
      searchService.searchPeople(query, viewerId, {
        page: 1,
        limit: 40,
        includeMessagingPolicy: true,
      }),
      Conversation.find({ participants: viewerId, isGroup: false })
        .select("_id participants")
        .lean(),
      Follow.find({ followingId: viewerId }).select("followerId").lean(),
    ]);

    const convByUser = new Map();
    existingConvs.forEach((c) => {
      const other = (c.participants || []).find((p) => String(p) !== String(viewerId));
      if (other) convByUser.set(String(other), String(c._id));
    });
    const followerSet = new Set(followersOfViewer.map((f) => String(f.followerId)));

    const eligible = people
      .filter((p) => {
        const hasConv = convByUser.has(String(p.id));
        if (hasConv) return true; // Existing conversations remain discoverable
        if (p.allowMessagesFrom === "nobody") return false;
        if (p.allowMessagesFrom === "followers") {
          // Target allows messages from their followers (viewer follows target) or mutuals
          return p.isFollowing || followerSet.has(String(p.id));
        }
        return true;
      })
      .map(({ allowMessagesFrom, ...rest }) => ({
        ...rest,
        existingConversationId: convByUser.get(String(rest.id)) || null,
      }));

    return res.json({
      success: true,
      people: eligible,
    });
  } catch (error) {
    return next(error);
  }
});

// GET Conversations List
router.get("/conversations", async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { q = "", tab = "all" } = req.query;
    const conversations = await messageService.listConversations(userId, { q, tab });
    res.json({
      success: true,
      count: conversations.length,
      conversations,
    });
  } catch (err) {
    next(err);
  }
});

// POST Create or Open Direct Conversation
router.post("/conversations", async (req, res, next) => {
  try {
    const currentUserId = req.user.id;
    const targetUserId = req.body?.userId || req.body?.recipientId;
    const conversation = await messageService.getOrCreateDirectConversation(currentUserId, targetUserId);
    return res.status(201).json({ success: true, conversation });
  } catch (error) {
    return next(error);
  }
});

// POST Create Group Conversation
router.post("/conversations/group", async (req, res, next) => {
  try {
    const conversation = await messageService.createGroupConversation(req.user.id, req.body || {});
    return res.status(201).json({ success: true, conversation });
  } catch (error) {
    return next(error);
  }
});

// POST Add Member to Group
router.post("/conversations/:id/members", async (req, res, next) => {
  try {
    const memberId = req.body?.userId || req.body?.memberId;
    const conversation = await messageService.addGroupMember(req.params.id, req.user.id, memberId);
    return res.json({ success: true, conversation });
  } catch (error) {
    return next(error);
  }
});

// DELETE Remove Member from Group
router.delete("/conversations/:id/members/:memberId", async (req, res, next) => {
  try {
    const conversation = await messageService.removeGroupMember(
      req.params.id,
      req.user.id,
      req.params.memberId
    );
    return res.json({ success: true, conversation });
  } catch (error) {
    return next(error);
  }
});

// POST Leave Group
router.post("/conversations/:id/leave", async (req, res, next) => {
  try {
    const result = await messageService.leaveGroup(req.params.id, req.user.id);
    return res.json({ success: true, ...result });
  } catch (error) {
    return next(error);
  }
});

// GET Single Conversation with Cursor-Paginated Messages
router.get("/conversations/:id", async (req, res, next) => {
  try {
    const { before = null, limit = 30 } = req.query;
    const conversation = await messageService.getConversationWithMessages(
      req.params.id,
      req.user.id,
      { before, limit }
    );
    res.json({ success: true, conversation });
  } catch (err) {
    next(err);
  }
});

// DELETE / Hide Conversation for Current User
router.delete("/conversations/:id", async (req, res, next) => {
  try {
    await messageService.deleteConversationForUser(req.params.id, req.user.id);
    res.json({ success: true, message: "Conversation deleted" });
  } catch (err) {
    next(err);
  }
});

// POST Mark Conversation Read
router.post("/conversations/:id/read", async (req, res, next) => {
  try {
    const result = await messageService.markConversationRead(req.params.id, req.user.id);
    if (!result) return res.status(404).json({ success: false, message: "Conversation not found" });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

// POST Accept Message Request
router.post("/conversations/:id/accept", async (req, res, next) => {
  try {
    const result = await messageService.acceptMessageRequest(req.params.id, req.user.id);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

// POST Reject Message Request
router.post("/conversations/:id/reject", async (req, res, next) => {
  try {
    const result = await messageService.rejectMessageRequest(req.params.id, req.user.id);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

// POST Pin / Archive / Mute Conversation
router.post("/conversations/:id/pin", async (req, res, next) => {
  try {
    const result = await messageService.toggleConversationFlag(req.params.id, req.user.id, "pinnedBy");
    res.json({ success: true, isPinned: result.pinnedBy });
  } catch (err) {
    next(err);
  }
});

router.post("/conversations/:id/archive", async (req, res, next) => {
  try {
    const result = await messageService.toggleConversationFlag(req.params.id, req.user.id, "archivedBy");
    res.json({ success: true, isArchived: result.archivedBy });
  } catch (err) {
    next(err);
  }
});

router.post("/conversations/:id/mute", async (req, res, next) => {
  try {
    const result = await messageService.toggleConversationFlag(req.params.id, req.user.id, "mutedBy");
    res.json({ success: true, isMuted: result.mutedBy });
  } catch (err) {
    next(err);
  }
});

// POST Toggle Block User in Conversation
router.post("/conversations/:id/block", async (req, res, next) => {
  try {
    const conv = await Conversation.findOne({ _id: req.params.id, participants: req.user.id }).lean();
    if (!conv) return res.status(404).json({ success: false, message: "Conversation not found" });
    const targetId = conv.participants.find((p) => String(p) !== String(req.user.id));
    if (!targetId) return res.status(400).json({ success: false, message: "Invalid conversation" });

    const existing = await Block.findOne({ blockerId: req.user.id, blockedId: targetId });
    let isBlocked = false;
    if (existing) {
      await Block.deleteOne({ _id: existing._id });
      isBlocked = false;
    } else {
      await Block.create({ blockerId: req.user.id, blockedId: targetId });
      isBlocked = true;
    }
    res.json({ success: true, isBlocked });
  } catch (err) {
    next(err);
  }
});

// POST Send Message
router.post(
  "/conversations/:id/messages",
  rateLimit("message", 60, 60),
  async (req, res, next) => {
    try {
      const result = await messageService.sendMessage(req.params.id, req.user.id, req.body || {});
      res.status(201).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH Edit Own Message
router.patch("/conversations/:id/messages/:messageId", async (req, res, next) => {
  try {
    const result = await messageService.editMessage(
      req.params.id,
      req.params.messageId,
      req.user.id,
      req.body?.text
    );
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

// POST React to a Message with Emoji
router.post("/conversations/:id/messages/:messageId/react", async (req, res, next) => {
  try {
    const { emoji } = req.body || {};
    if (!emoji) return res.status(400).json({ success: false, message: "Emoji is required" });
    const result = await messageService.reactToMessage(
      req.params.id,
      req.params.messageId,
      req.user.id,
      emoji
    );
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

// POST Toggle Like on a Message
router.post("/conversations/:id/messages/:messageId/like", async (req, res, next) => {
  try {
    const result = await messageService.reactToMessage(
      req.params.id,
      req.params.messageId,
      req.user.id,
      "❤️"
    );
    const isLiked = result.reactions.some(
      (r) => r.userId === String(req.user.id) && r.emoji === "❤️"
    );
    const io = getIO();
    if (io) {
      io.to(`chat:${req.params.id}`).emit("message:liked", {
        chatId: req.params.id,
        messageId: req.params.messageId,
        isLiked,
      });
    }
    res.json({ success: true, isLiked, ...result });
  } catch (err) {
    next(err);
  }
});

// POST Forward Message
router.post("/conversations/:id/messages/:messageId/forward", async (req, res, next) => {
  try {
    const { targetChatIds } = req.body || {};
    if (!Array.isArray(targetChatIds) || targetChatIds.length === 0) {
      return res.status(400).json({ success: false, message: "targetChatIds array is required" });
    }
    const results = await messageService.forwardMessage(
      req.params.id,
      req.params.messageId,
      targetChatIds,
      req.user.id
    );
    res.json({ success: true, count: results.length, forwarded: results });
  } catch (err) {
    next(err);
  }
});

// POST Report Message
router.post("/conversations/:id/messages/:messageId/report", async (req, res, next) => {
  try {
    const result = await messageService.reportMessage(
      req.params.id,
      req.params.messageId,
      req.user.id,
      req.body?.reason
    );
    res.status(201).json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

// DELETE Unsend Message (or delete for self via ?scope=me)
router.delete("/conversations/:id/messages/:messageId", async (req, res, next) => {
  try {
    const result =
      req.query.scope === "me"
        ? await messageService.deleteMessageForMe(
            req.params.id,
            req.params.messageId,
            req.user.id
          )
        : await messageService.unsendMessage(
            req.params.id,
            req.params.messageId,
            req.user.id
          );
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
