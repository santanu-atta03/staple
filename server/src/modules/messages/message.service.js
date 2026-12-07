const mongoose = require("mongoose");
const Conversation = require("./conversation.model");
const Message = require("./message.model");
const Post = require("../posts/post.model")
const User = require("../users/user.model");
const Follow = require("../follows/follow.model");
const Block = require("../users/block.model");
const Report = require("../users/report.model");
const { getIO, isUserOnline } = require("../../config/socket");

const buildDirectKey = (idA, idB) => [String(idA), String(idB)].sort().join("_");

const formatTime = (date) => {
  if (!date) return "";
  try {
    return new Date(date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
};

const formatMessage = (msg, viewerId) => {
  const viewerStr = viewerId ? String(viewerId) : "";
  const senderObj = msg.senderId && typeof msg.senderId === "object" ? msg.senderId : null;
  const senderIdStr = senderObj ? String(senderObj._id) : String(msg.senderId);
  const isMe = viewerStr && senderIdStr === viewerStr;
  const readBy = (msg.readBy || []).map((id) => String(id));
  const deliveredTo = (msg.deliveredTo || []).map((id) => String(id));
  const reactions = (msg.reactions || []).map((r) => ({
    userId: String(r.userId),
    emoji: r.emoji,
  }));

  return {
    id: String(msg._id),
    _id: String(msg._id),
    conversationId: String(msg.conversationId),
    clientTempId: msg.clientTempId || null,
    senderId: senderIdStr,
    senderName: senderObj ? senderObj.fullName || senderObj.username : "",
    senderAvatar: senderObj ? senderObj.avatar || "/default-avatar.svg" : "/default-avatar.svg",
    sender: isMe ? "me" : "them",
    text: msg.isDeleted ? "This message was unsent" : msg.text || "",
    type: msg.type || "text",
    mediaUrl: msg.isDeleted ? null : msg.mediaUrl || null,
    mediaMeta: msg.mediaMeta || null,
    replyTo: msg.replyTo?.messageId
      ? {
          id: String(msg.replyTo.messageId),
          text: msg.replyTo.text || "",
          senderId: msg.replyTo.senderId ? String(msg.replyTo.senderId) : "",
          senderName: msg.replyTo.senderName || "",
        }
      : null,
    forwarded: Boolean(msg.forwarded),
    reactions,
    isLiked: reactions.some((r) => r.userId === viewerStr && r.emoji === "❤️"),
    status: readBy.some((id) => id !== senderIdStr)
      ? "read"
      : deliveredTo.some((id) => id !== senderIdStr)
      ? "delivered"
      : msg.status || "sent",
    read: readBy.some((id) => id !== senderIdStr),
    isEdited: Boolean(msg.isEdited),
    isDeleted: Boolean(msg.isDeleted),
    createdAt: msg.createdAt,
    time: formatTime(msg.createdAt),
  };
};

const formatConversation = (
  conv,
  viewerId,
  { blockedSet = new Set(), messages = null } = {}
) => {
  const viewerStr = String(viewerId);

  const participants = (conv.participants || []).filter(
    (p) => p && typeof p === "object"
  );

  const otherParticipants = participants.filter(
    (p) => String(p._id) !== viewerStr
  );

  const other = otherParticipants[0] || participants[0] || {};

  const otherId = other._id ? String(other._id) : "";

  const unreadMap = conv.unreadCounts;

  const unreadCount =
    unreadMap instanceof Map
      ? unreadMap.get(viewerStr) || 0
      : unreadMap?.[viewerStr] || 0;

  return {
    id: String(conv._id),
    _id: String(conv._id),

    // Return complete participant details
    participants: participants.map((p) => ({
      _id: String(p._id),
      fullName: p.fullName || "",
      username: p.username || "",
      followersCount : p.followersCount || 0,
      followingCount : p.followingCount || 0,
      avatar: p.avatar || "/default-avatar.svg",
      isOnline: p.privacySettings?.activeStatus === false ? false : isUserOnline(String(p._id)),
    })),

    userId: otherId,

    name: conv.isGroup
      ? conv.groupName || "Group"
      : other.fullName || other.username || "User",

    username: other.username || "",
    avatar: conv.isGroup ? (conv.groupAvatar || "/default-avatar.svg") : (other.avatar || "/default-avatar.svg"),
    isOnline: otherId && other.privacySettings?.activeStatus !== false ? isUserOnline(otherId) : false,

    isGroup: Boolean(conv.isGroup),
    groupAdmins: (conv.groupAdmins || []).map((id) => String(id)),
    status: conv.status || "active",
    requestedBy: conv.requestedBy ? String(conv.requestedBy) : null,

    isPinned: (conv.pinnedBy || []).some(
      (id) => String(id) === viewerStr
    ),

    isArchived: (conv.archivedBy || []).some(
      (id) => String(id) === viewerStr
    ),

    isMuted: (conv.mutedBy || []).some(
      (id) => String(id) === viewerStr
    ),

    isBlocked: otherId ? blockedSet.has(otherId) : false,

    unreadCount,
    lastMessage: conv.lastMessage?.text || "",
    time: conv.lastMessageAt ? formatTime(conv.lastMessageAt) : "",
    lastMessageAt: conv.lastMessageAt || conv.updatedAt,

    ...(messages !== null ? { messages } : {}),
  };
};

const getBlockedSet = async (userId) => {
  const blocks = await Block.find({
    $or: [{ blockerId: userId }, { blockedId: userId }],
  })
    .select("blockerId blockedId")
    .lean();
  const uid = String(userId);
  return new Set(blocks.map((b) => (String(b.blockerId) === uid ? String(b.blockedId) : String(b.blockerId))));
};

const getOrCreateDirectConversation = async (currentUserId, targetUserId) => {
  if (!mongoose.isValidObjectId(targetUserId)) {
    const err = new Error("User not found");
    err.statusCode = 404;
    throw err;
  }
  if (String(currentUserId) === String(targetUserId)) {
    const err = new Error("Cannot start a conversation with yourself");
    err.statusCode = 400;
    throw err;
  }

  const [target, blockedSet] = await Promise.all([
    User.findOne({ _id: targetUserId, isActive: true, deletedAt: null })
      .select("_id username fullName avatar isPrivate")
      .lean(),
    getBlockedSet(currentUserId),
  ]);

  if (!target) {
    const err = new Error("User not found");
    err.statusCode = 404;
    throw err;
  }
  if (blockedSet.has(String(target._id))) {
    const err = new Error("Cannot message this user due to block settings");
    err.statusCode = 403;
    throw err;
  }

  const directKey = buildDirectKey(currentUserId, target._id);
  let conv = await Conversation.findOne({ directKey })
    .populate("participants", "username fullName avatar followersCount followingCount isPrivate")
    .lean();

  if (conv) {
    // Un-hide if previously deleted by currentUserId
    if ((conv.deletedBy || []).some((id) => String(id) === String(currentUserId))) {
      await Conversation.updateOne({ _id: conv._id }, { $pull: { deletedBy: currentUserId } });
    }
    return formatConversation(conv, currentUserId, { blockedSet });
  }

  let status = "active";
  let requestedBy = null;
  if (target.isPrivate) {
    const follows = await Follow.exists({ followerId: currentUserId, followingId: target._id });
    if (!follows) {
      status = "request";
      requestedBy = currentUserId;
    }
  }

  try {
    const created = await Conversation.create({
      participants: [currentUserId, target._id],
      directKey,
      status,
      requestedBy,
    });
    conv = await Conversation.findById(created._id)
      .populate("participants", "username fullName avatar followersCount followingCount isPrivate")
      .lean();
  } catch (err) {
    // Handle concurrent duplicate creation race on directKey
    if (err.code === 11000) {
      conv = await Conversation.findOne({ directKey })
        .populate("participants", "username fullName avatar followersCount followingCount isPrivate")
        .lean();
    } else {
      throw err;
    }
  }

  return formatConversation(conv, currentUserId, { blockedSet });
};

const listConversations = async (userId, { q = "", tab = "all" } = {}) => {
  const blockedSet = await getBlockedSet(userId);
  const filter = {
    participants: userId,
    deletedBy: { $ne: userId },
  };

  if (tab === "requests") {
    filter.status = "request";
    filter.requestedBy = { $ne: userId };
  } else if (tab === "archived") {
    filter.archivedBy = userId;
  } else {
    filter.archivedBy = { $ne: userId };
    // Show active conversations plus requests initiated by the viewer
    filter.$or = [{ status: "active" }, { status: "request", requestedBy: userId }];
  }

  const docs = await Conversation.find(filter)
    .sort({ lastMessageAt: -1 })
    .limit(50)
    .populate("participants", "username fullName avatar followersCount followingCount isPrivate")
    .lean();

  let formatted = docs.map((c) => formatConversation(c, userId, { blockedSet }));

  if (tab === "unread") {
    formatted = formatted.filter((c) => c.unreadCount > 0);
  } else if (tab === "pinned") {
    formatted = formatted.filter((c) => c.isPinned);
  }

  const trimmedQ = String(q || "").trim().toLowerCase();
  if (trimmedQ) {
    formatted = formatted.filter(
      (c) =>
        c.name.toLowerCase().includes(trimmedQ) ||
        c.username.toLowerCase().includes(trimmedQ) ||
        c.lastMessage.toLowerCase().includes(trimmedQ)
    );
  }

  // Sort pinned conversations first
  formatted.sort((a, b) => Number(b.isPinned) - Number(a.isPinned));
  return formatted;
};

const getConversationWithMessages = async (conversationId, userId, { before = null, limit = 30 } = {}) => {
  if (!mongoose.isValidObjectId(conversationId)) {
    const err = new Error("Conversation not found");
    err.statusCode = 404;
    throw err;
  }

  const conv = await Conversation.findOne({ _id: conversationId, participants: userId })
    .populate("participants", "username fullName avatar followersCount followingCount isPrivate")
    .lean();
  if (!conv) {
    const err = new Error("Conversation not found");
    err.statusCode = 404;
    throw err;
  }

  const safeLimit = Math.min(Math.max(1, parseInt(limit, 10) || 30), 60);
  const msgFilter = {
    conversationId,
    deletedFor: { $ne: userId },
  };
  if (before) {
    msgFilter.createdAt = { $lt: new Date(before) };
  }

  const docs = await Message.find(msgFilter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(safeLimit + 1)
    .populate("senderId", "username fullName avatar")
    .lean();

  const hasMore = docs.length > safeLimit;
  const sliced = (hasMore ? docs.slice(0, safeLimit) : docs).reverse();
  const messages = sliced.map((m) => formatMessage(m, userId));
  const blockedSet = await getBlockedSet(userId);

  return {
    ...formatConversation(conv, userId, { blockedSet, messages }),
    hasMore,
    nextCursor: sliced[0]?.createdAt || null,
  };
};

const sendMessage = async (
  conversationId,
  userId,
  { text = "", type = "text", mediaUrl = null, mediaMeta = null, replyTo = null, forwarded = false, clientTempId = null }
) => {
  if (!mongoose.isValidObjectId(conversationId)) {
    const err = new Error("Conversation not found");
    err.statusCode = 404;
    throw err;
  }

  const conv = await Conversation.findOne({ _id: conversationId, participants: userId });
  if (!conv) {
    const err = new Error("Conversation not found");
    err.statusCode = 404;
    throw err;
  }

  const blockedSet = await getBlockedSet(userId);
  const otherIds = conv.participants.map((p) => String(p)).filter((id) => id !== String(userId));
  if (otherIds.some((id) => blockedSet.has(id))) {
    const err = new Error("Cannot send message due to block settings");
    err.statusCode = 403;
    throw err;
  }

  // Idempotency check for retries
  if (clientTempId) {
    const existing = await Message.findOne({
      conversationId,
      senderId: userId,
      clientTempId: String(clientTempId),
    })
      .populate("senderId", "username fullName avatar")
      .lean();
    if (existing) {
      const formattedExisting = formatMessage(existing, userId);
      return {
        message: formattedExisting,
        conversation: formatConversation(conv.toObject(), userId, { blockedSet }),
      };
    }
  }

  const trimmedText = String(text || "").trim();
  if (!trimmedText && !mediaUrl) {
    const err = new Error("Message content or attachment is required");
    err.statusCode = 400;
    throw err;
  }

  let replyPayload = undefined;
  if (replyTo && (replyTo.id || replyTo.messageId)) {
    const refId = replyTo.id || replyTo.messageId;
    if (mongoose.isValidObjectId(refId)) {
      const orig = await Message.findOne({ _id: refId, conversationId })
        .populate("senderId", "username fullName")
        .lean();
      if (orig) {
        replyPayload = {
          messageId: orig._id,
          text: orig.isDeleted ? "This message was unsent" : orig.text || orig.type,
          senderId: orig.senderId?._id || orig.senderId,
          senderName: orig.senderId?.fullName || orig.senderId?.username || "",
        };
      }
    }
  }

  const onlineOthers = otherIds.filter((id) => isUserOnline(id));
  const created = await Message.create({
    conversationId,
    senderId: userId,
    clientTempId: clientTempId ? String(clientTempId) : null,
    text: trimmedText,
    type,
    mediaUrl,
    mediaMeta: mediaMeta || undefined,
    replyTo: replyPayload,
    forwarded: Boolean(forwarded),
    deliveredTo: onlineOthers,
    readBy: [userId],
    status: onlineOthers.length > 0 ? "delivered" : "sent",
  });

  const previewText =
    trimmedText ||
    (type === "image"
      ? "Sent an image"
      : type === "video"
      ? "Sent a video"
      : type === "audio"
      ? "Sent a voice message"
      : "Sent an attachment");

  conv.lastMessage = {
    text: previewText,
    senderId: userId,
    type,
    createdAt: created.createdAt,
  };
  conv.lastMessageAt = created.createdAt;
  conv.deletedBy = [];
  for (const oid of otherIds) {
    const current = conv.unreadCounts.get(oid) || 0;
    conv.unreadCounts.set(oid, current + 1);
  }
  await conv.save();

  const populatedMsg = await Message.findById(created._id)
    .populate("senderId", "username fullName avatar")
    .lean();
  const populatedConv = await Conversation.findById(conv._id)
    .populate("participants", "username fullName avatar isPrivate")
    .lean();

  const formattedMsg = formatMessage(populatedMsg, userId);

  const io = getIO();
  if (io) {
    for (const pid of conv.participants) {
      const pidStr = String(pid);
      const viewerMsg = formatMessage(populatedMsg, pidStr);
      io.to(`user:${pidStr}`).emit("message:received", {
        chatId: String(conv._id),
        conversationId: String(conv._id),
        message: viewerMsg,
      });
      io.to(`user:${pidStr}`).emit("conversation:updated", {
        chatId: String(conv._id),
        conversation: formatConversation(populatedConv, pidStr, { blockedSet }),
      });
    }
  }

  // ── MESSAGE notification for each other participant ─────────────────────────
  try {
    const notifService = require("../notifications/notification.service");
    for (const oid of otherIds) {
      const notif = await notifService.createNotification({
        recipientId: oid,
        actorId: userId,
        type: "MESSAGE",
        conversationId: conv._id,
        meta: { preview: previewText.slice(0, 80) },
      });
      if (io && notif) {
        const unreadCount = await notifService.getUnreadCount(oid);
        io.to(`user:${oid}`).emit("notification:new", { unreadCount, notification: notif });
      }
    }
  } catch {}

  return {
    message: formattedMsg,
    conversation: formatConversation(populatedConv, userId, { blockedSet }),
  };
};

const markConversationRead = async (conversationId, userId) => {
  if (!mongoose.isValidObjectId(conversationId)) return null;
  const conv = await Conversation.findOne({ _id: conversationId, participants: userId });
  if (!conv) return null;

  await Message.updateMany(
    {
      conversationId,
      senderId: { $ne: userId },
      readBy: { $ne: userId },
    },
    {
      $addToSet: { readBy: userId, deliveredTo: userId },
      $set: { status: "read" },
    }
  );

  conv.unreadCounts.set(String(userId), 0);
  await conv.save();

  const io = getIO();
  if (io) {
    io.to(`chat:${conversationId}`).emit("message:read", {
      chatId: String(conversationId),
      readerId: String(userId),
    });
    const populatedConv = await Conversation.findById(conversationId)
      .populate("participants", "username fullName avatar isPrivate privacySettings.activeStatus")
      .lean();
    if (populatedConv) {
      io.to(`user:${String(userId)}`).emit("conversation:updated", {
        chatId: String(conversationId),
        conversation: formatConversation(populatedConv, userId),
      });
    }
  }

  return { conversationId: String(conversationId), unreadCount: 0 };
};

const editMessage = async (conversationId, messageId, userId, text) => {
  const trimmed = String(text || "").trim();
  if (!trimmed) {
    const err = new Error("Message text is required");
    err.statusCode = 400;
    throw err;
  }

  const msg = await Message.findOne({
    _id: messageId,
    conversationId,
    senderId: userId,
    isDeleted: { $ne: true },
  });
  if (!msg) {
    const err = new Error("Message not found or unauthorized");
    err.statusCode = 404;
    throw err;
  }

  msg.text = trimmed;
  msg.isEdited = true;
  msg.editedAt = new Date();
  await msg.save();

  const populated = await Message.findById(msg._id)
    .populate("senderId", "username fullName avatar")
    .lean();
  const formatted = formatMessage(populated, userId);

  const io = getIO();
  if (io) {
    io.to(`chat:${conversationId}`).emit("message:edited", {
      chatId: String(conversationId),
      message: formatted,
    });
  }

  return { message: formatted };
};

const unsendMessage = async (conversationId, messageId, userId) => {
  const msg = await Message.findOne({ _id: messageId, conversationId, senderId: userId });
  if (!msg) {
    const err = new Error("Message not found or unauthorized");
    err.statusCode = 404;
    throw err;
  }

  msg.isDeleted = true;
  msg.text = "This message was unsent";
  msg.mediaUrl = null;
  await msg.save();

  const latest = await Message.findOne({ conversationId, isDeleted: { $ne: true } })
    .sort({ createdAt: -1 })
    .lean();
  const lastMessageText = latest ? latest.text || "Sent an attachment" : "Message unsent";
  await Conversation.updateOne(
    { _id: conversationId },
    { $set: { "lastMessage.text": lastMessageText } }
  );

  const io = getIO();
  if (io) {
    io.to(`chat:${conversationId}`).emit("message:unsent", {
      chatId: String(conversationId),
      messageId: String(messageId),
      lastMessage: lastMessageText,
    });
  }

  return { messageId: String(messageId), lastMessage: lastMessageText };
};

const reactToMessage = async (conversationId, messageId, userId, emoji) => {
  const conv = await Conversation.findOne({ _id: conversationId, participants: userId }).lean();
  if (!conv) {
    const err = new Error("Conversation not found");
    err.statusCode = 404;
    throw err;
  }

  const msg = await Message.findOne({ _id: messageId, conversationId, isDeleted: { $ne: true } });
  if (!msg) {
    const err = new Error("Message not found");
    err.statusCode = 404;
    throw err;
  }

  const existingIdx = msg.reactions.findIndex(
    (r) => String(r.userId) === String(userId) && r.emoji === emoji
  );
  if (existingIdx >= 0) {
    msg.reactions.splice(existingIdx, 1);
  } else {
    // One reaction per user or replace previous
    msg.reactions = msg.reactions.filter((r) => String(r.userId) !== String(userId));
    msg.reactions.push({ userId, emoji });
  }
  await msg.save();

  const formattedReactions = msg.reactions.map((r) => ({
    userId: String(r.userId),
    emoji: r.emoji,
  }));

  const io = getIO();
  if (io) {
    io.to(`chat:${conversationId}`).emit("message:reacted", {
      chatId: String(conversationId),
      messageId: String(messageId),
      reactions: formattedReactions,
    });
  }

  return { chatId: String(conversationId), messageId: String(messageId), reactions: formattedReactions };
};

const forwardMessage = async (sourceChatId, messageId, targetChatIds, userId) => {
  const sourceMsg = await Message.findOne({
    _id: messageId,
    conversationId: sourceChatId,
    isDeleted: { $ne: true },
  }).lean();
  if (!sourceMsg) {
    const err = new Error("Message not found");
    err.statusCode = 404;
    throw err;
  }

  const results = [];
  for (const targetId of targetChatIds) {
    try {
      const sent = await sendMessage(targetId, userId, {
        text: sourceMsg.text,
        type: sourceMsg.type,
        mediaUrl: sourceMsg.mediaUrl,
        forwarded: true,
      });
      results.push({ chatId: String(targetId), ...sent });
    } catch {}
  }
  return results;
};

const toggleConversationFlag = async (conversationId, userId, field) => {
  const conv = await Conversation.findOne({ _id: conversationId, participants: userId });
  if (!conv) {
    const err = new Error("Conversation not found");
    err.statusCode = 404;
    throw err;
  }

  const arr = conv[field] || [];
  const exists = arr.some((id) => String(id) === String(userId));
  if (exists) {
    conv[field] = arr.filter((id) => String(id) !== String(userId));
  } else {
    conv[field].push(userId);
  }
  await conv.save();
  return { [field]: !exists };
};

const acceptMessageRequest = async (conversationId, userId) => {
  const conv = await Conversation.findOne({ _id: conversationId, participants: userId });
  if (!conv) {
    const err = new Error("Conversation not found");
    err.statusCode = 404;
    throw err;
  }
  conv.status = "active";
  await conv.save();
  return { status: "active" };
};

const deleteConversationForUser = async (conversationId, userId) => {
  const conv = await Conversation.findOne({ _id: conversationId, participants: userId });
  if (!conv) {
    const err = new Error("Conversation not found");
    err.statusCode = 404;
    throw err;
  }
  await Conversation.updateOne({ _id: conversationId }, { $addToSet: { deletedBy: userId } });
  await Message.updateMany({ conversationId }, { $addToSet: { deletedFor: userId } });
  return { success: true };
};

const reportMessage = async (conversationId, messageId, userId, reason) => {
  const conv = await Conversation.findOne({ _id: conversationId, participants: userId }).lean();
  if (!conv) {
    const err = new Error("Conversation not found");
    err.statusCode = 404;
    throw err;
  }
  const report = await Report.create({
    reporterId: userId,
    targetType: "message",
    targetId: messageId,
    reason: String(reason || "Inappropriate message").slice(0, 500),
  });
  return { reportId: String(report._id) };
};

const deleteMessageForMe = async (conversationId, messageId, userId) => {
  const conv = await Conversation.findOne({ _id: conversationId, participants: userId }).select("_id").lean();
  if (!conv) {
    const err = new Error("Conversation not found");
    err.statusCode = 404;
    throw err;
  }
  const msg = await Message.findOneAndUpdate(
    { _id: messageId, conversationId },
    { $addToSet: { deletedFor: userId } },
    { returnDocument: "after" }
  );
  if (!msg) {
    const err = new Error("Message not found");
    err.statusCode = 404;
    throw err;
  }
  return { messageId: String(messageId), scope: "me" };
};

const createGroupConversation = async (creatorId, { groupName = "", participantIds = [], groupAvatar = "" } = {}) => {
  const cleanName = String(groupName || "").trim();
  if (!cleanName) {
    const err = new Error("Group name is required");
    err.statusCode = 400;
    throw err;
  }
  const blockedSet = await getBlockedSet(creatorId);
  const uniqueIds = Array.from(
    new Set([String(creatorId), ...(participantIds || []).map((id) => String(id))])
  ).filter((id) => mongoose.isValidObjectId(id) && !blockedSet.has(id));

  if (uniqueIds.length < 2) {
    const err = new Error("At least 2 eligible participants are required for a group");
    err.statusCode = 400;
    throw err;
  }

  const created = await Conversation.create({
    participants: uniqueIds,
    isGroup: true,
    groupName: cleanName.slice(0, 100),
    groupAvatar: String(groupAvatar || ""),
    groupAdmins: [creatorId],
    status: "active",
  });

  const populated = await Conversation.findById(created._id)
    .populate("participants", "username fullName avatar followersCount followingCount isPrivate privacySettings.activeStatus")
    .lean();

  const io = getIO();
  if (io) {
    for (const pid of uniqueIds) {
      io.to(`user:${pid}`).emit("conversation:updated", {
        chatId: String(created._id),
        conversation: formatConversation(populated, pid, { blockedSet }),
      });
    }
  }

  return formatConversation(populated, creatorId, { blockedSet });
};

const addGroupMember = async (conversationId, adminId, memberId) => {
  if (!mongoose.isValidObjectId(conversationId) || !mongoose.isValidObjectId(memberId)) {
    const err = new Error("Invalid conversation or member ID");
    err.statusCode = 400;
    throw err;
  }
  const conv = await Conversation.findOne({ _id: conversationId, isGroup: true, participants: adminId });
  if (!conv) {
    const err = new Error("Group conversation not found");
    err.statusCode = 404;
    throw err;
  }
  if (!(conv.groupAdmins || []).some((id) => String(id) === String(adminId))) {
    const err = new Error("Only group admins can add members");
    err.statusCode = 403;
    throw err;
  }
  const blockedSet = await getBlockedSet(adminId);
  if (blockedSet.has(String(memberId))) {
    const err = new Error("Cannot add blocked user");
    err.statusCode = 403;
    throw err;
  }
  await Conversation.updateOne({ _id: conversationId }, { $addToSet: { participants: memberId } });
  const populated = await Conversation.findById(conversationId)
    .populate("participants", "username fullName avatar followersCount followingCount isPrivate privacySettings.activeStatus")
    .lean();
  return formatConversation(populated, adminId, { blockedSet });
};

const removeGroupMember = async (conversationId, adminId, memberId) => {
  const conv = await Conversation.findOne({ _id: conversationId, isGroup: true, participants: adminId });
  if (!conv) {
    const err = new Error("Group conversation not found");
    err.statusCode = 404;
    throw err;
  }
  if (!(conv.groupAdmins || []).some((id) => String(id) === String(adminId))) {
    const err = new Error("Only group admins can remove members");
    err.statusCode = 403;
    throw err;
  }
  if (String(memberId) === String(adminId)) {
    const err = new Error("Use leave group to exit");
    err.statusCode = 400;
    throw err;
  }
  await Conversation.updateOne(
    { _id: conversationId },
    { $pull: { participants: memberId, groupAdmins: memberId } }
  );
  const populated = await Conversation.findById(conversationId)
    .populate("participants", "username fullName avatar followersCount followingCount isPrivate privacySettings.activeStatus")
    .lean();
  return formatConversation(populated, adminId);
};

const leaveGroup = async (conversationId, userId) => {
  const conv = await Conversation.findOne({ _id: conversationId, isGroup: true, participants: userId });
  if (!conv) {
    const err = new Error("Group conversation not found");
    err.statusCode = 404;
    throw err;
  }
  await Conversation.updateOne(
    { _id: conversationId },
    { $pull: { participants: userId, groupAdmins: userId } }
  );
  return { left: true, conversationId: String(conversationId) };
};

const rejectMessageRequest = async (conversationId, userId) => {
  const conv = await Conversation.findOne({ _id: conversationId, participants: userId, status: "request" });
  if (!conv) {
    const err = new Error("Message request not found");
    err.statusCode = 404;
    throw err;
  }
  await Conversation.updateOne({ _id: conversationId }, { $addToSet: { deletedBy: userId } });
  return { rejected: true, conversationId: String(conversationId) };
};

module.exports = {
  getOrCreateDirectConversation,
  createGroupConversation,
  addGroupMember,
  removeGroupMember,
  leaveGroup,
  listConversations,
  getConversationWithMessages,
  sendMessage,
  markConversationRead,
  editMessage,
  unsendMessage,
  deleteMessageForMe,
  reactToMessage,
  forwardMessage,
  toggleConversationFlag,
  acceptMessageRequest,
  rejectMessageRequest,
  deleteConversationForUser,
  reportMessage,
};
