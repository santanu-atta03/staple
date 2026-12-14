const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const Session = require("../modules/auth/session.model");
const User = require("../modules/users/user.model");
const Post = require("../modules/posts/post.model");
const Conversation = require("../modules/messages/conversation.model");
const { canViewPost } = require("../modules/posts/post.service");
const store = require("./store");
const { getAccessSecret } = require("../utils/token.utils");

let io = null;
const onlineUsers = new Map();

const isUserOnline = (userId) => {
  const sockets = onlineUsers.get(String(userId));
  return Boolean(sockets && sockets.size > 0);
};

const initSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: {
      origin: process.env.FRONTEND_URL || "http://localhost:5173",
      credentials: true,
    },
    maxHttpBufferSize: 1e6,
    pingTimeout: 20000,
    pingInterval: 25000,
  });

  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.split(" ")[1];
      if (!token || mongoose.connection.readyState !== 1) {
        return next(new Error("Authentication required"));
      }

      const decoded = jwt.verify(token, getAccessSecret(), {
        issuer: "social-platform",
        audience: "social-platform-api",
        algorithms: ["HS256"],
      });
      if (!decoded.sessionId || !mongoose.isValidObjectId(decoded.sub)) {
        return next(new Error("Invalid authentication token"));
      }

      const [session, user] = await Promise.all([
        Session.findOne({
          _id: decoded.sessionId,
          userId: decoded.sub,
          revokedAt: null,
          expiresAt: { $gt: new Date() },
        }).select("_id"),
        User.findOne({
          _id: decoded.sub,
          isActive: true,
          emailVerified: true,
        }).select("_id privacySettings.activeStatus"),
      ]);
      if (!session || !user) return next(new Error("Session expired"));

      socket.userId = user._id.toString();
      socket.sessionId = decoded.sessionId.toString();
      socket.showActiveStatus = user.privacySettings?.activeStatus !== false;
      return next();
    } catch (error) {
      return next(new Error("Invalid or expired authentication token"));
    }
  });

  io.on("connection", (socket) => {
    const uid = String(socket.userId);
    socket.join(`user:${uid}`);

    if (socket.showActiveStatus !== false) {
      if (!onlineUsers.has(uid)) onlineUsers.set(uid, new Set());
      const wasOffline = onlineUsers.get(uid).size === 0;
      onlineUsers.get(uid).add(socket.id);
      if (wasOffline) {
        io.emit("user:online", { userId: uid });
      }
    }

    socket.on("post:join", async (postId) => {
      try {
        const post = await Post.findById(postId)
          .select("authorId visibility isDeleted")
          .lean();
        if (await canViewPost(post, socket.userId)) socket.join(`post:${postId}`);
      } catch (error) {
        socket.emit("error", { message: "Could not join post updates" });
      }
    });
    socket.on("post:leave", (postId) => socket.leave(`post:${postId}`));

    socket.on("engagement:join", async ({ targetType, targetId }) => {
      try {
        if (!targetType || !mongoose.isValidObjectId(targetId)) return;
        if (targetType === "Post" || targetType === "Reel") {
          const post = await Post.findById(targetId)
            .select("authorId visibility isDeleted")
            .lean();
          if (await canViewPost(post, socket.userId)) {
            socket.join(`engagement:${targetType}:${targetId}`);
          }
        } else {
          socket.join(`engagement:${targetType}:${targetId}`);
        }
      } catch {}
    });
    socket.on("engagement:leave", ({ targetType, targetId }) => {
      if (targetType && targetId) {
        socket.leave(`engagement:${targetType}:${targetId}`);
      }
    });

    socket.on("chat:join", async (chatId) => {
      try {
        if (mongoose.connection.readyState === 1 && mongoose.isValidObjectId(chatId)) {
          const member = await Conversation.exists({ _id: chatId, participants: socket.userId });
          if (member) socket.join(`chat:${chatId}`);
          return;
        }
        if (store.getConversationById(chatId, socket.userId)) socket.join(`chat:${chatId}`);
      } catch {}
    });
    socket.on("chat:leave", (chatId) => socket.leave(`chat:${chatId}`));

    socket.on("typing:start", ({ chatId }) => {
      if (chatId && socket.rooms.has(`chat:${chatId}`)) {
        socket.to(`chat:${chatId}`).emit("typing:start", { chatId, userId: uid });
      }
    });
    socket.on("typing:stop", ({ chatId }) => {
      if (chatId && socket.rooms.has(`chat:${chatId}`)) {
        socket.to(`chat:${chatId}`).emit("typing:stop", { chatId, userId: uid });
      }
    });

    socket.on("disconnect", () => {
      const sockets = onlineUsers.get(uid);
      if (sockets) {
        sockets.delete(socket.id);
        if (sockets.size === 0) {
          onlineUsers.delete(uid);
          io.emit("user:offline", { userId: uid });
        }
      }
    });
  });

  return io;
};

const getIO = () => io;

module.exports = { initSocket, getIO, isUserOnline };
