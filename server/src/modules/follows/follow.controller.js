const mongoose = require("mongoose");
const followService = require("./follow.service");
const User = require("../users/user.model");
const Follow = require("./follow.model");
const FollowRequest = require("./follow-request.model");
const store = require("../../config/store");
const notifService = require("../notifications/notification.service");

// ─── Helpers ──────────────────────────────────────────────────────────────────
const emitNotification = async (io, recipientId, notif) => {
  if (!io || !recipientId) return;
  try {
    const unreadCount = await notifService.getUnreadCount(recipientId);
    io.to(`user:${recipientId}`).emit("notification:new", { unreadCount, notification: notif });
  } catch {}
};

// ─── Toggle Follow ─────────────────────────────────────────────────────────────
const toggleFollow = async (req, res, next) => {
  try {
    const followerId = req.user?._id || req.user?.id;
    const { userId: followingId } = req.params;

    if (!mongoose.isValidObjectId(followingId) || !mongoose.isValidObjectId(followerId)) {
      // Fallback to store for non-ObjectId scenarios
      const storeResult = store.toggleFollow(followingId, followerId?.toString() || "default_user");
      const following = storeResult ? storeResult.isFollowing : true;
      return res.json({ success: true, following, followerCount: following ? 1 : 0 });
    }

    const target = await User.findOne({ _id: followingId, isActive: true })
      .select("_id isPrivate username followersCount");
    if (!target) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    const fIdStr = followerId.toString();
    const tIdStr = target._id.toString();

    if (fIdStr === tIdStr) {
      return res.status(400).json({ success: false, message: "You cannot follow yourself" });
    }

    // Check current follow state
    const existingFollow = await Follow.findOne({ followerId: fIdStr, followingId: tIdStr });

    let io = null;
    try { io = require("../../config/socket").getIO(); } catch {}

    if (existingFollow) {
      // ── UNFOLLOW ──────────────────────────────────────────────────────────
      await Follow.deleteOne({ followerId: fIdStr, followingId: tIdStr });

      // Update counts
      const [followerCount, followingCount] = await Promise.all([
        Follow.countDocuments({ followingId: tIdStr }),
        Follow.countDocuments({ followerId: fIdStr }),
      ]);
      await Promise.all([
        User.findByIdAndUpdate(tIdStr, { $set: { followersCount: followerCount } }),
        User.findByIdAndUpdate(fIdStr, { $set: { followingCount } }),
      ]);

      // Invalidate redis sets
      const redis = require("../../config/redis");
      await Promise.all([
        redis.del(`followers:${tIdStr}`),
        redis.del(`following:${fIdStr}`),
      ]);

      // Remove FOLLOW notification
      await notifService.removeSocialNotification(tIdStr, fIdStr, "FOLLOW");

      store.toggleFollow(tIdStr, fIdStr);
      return res.json({ success: true, following: false, followerCount });

    } else if (target.isPrivate) {
      // ── PRIVATE: send follow request ──────────────────────────────────────
      const existingReq = await FollowRequest.findOne({ requesterId: fIdStr, targetId: tIdStr });

      if (existingReq) {
        // Cancel pending request
        await FollowRequest.deleteOne({ requesterId: fIdStr, targetId: tIdStr });
        await notifService.removeSocialNotification(tIdStr, fIdStr, "FOLLOW_REQUEST");
        return res.json({ success: true, following: false, requested: false, followerCount: target.followersCount || 0 });
      }

      // Create new follow request
      await FollowRequest.create({ requesterId: fIdStr, targetId: tIdStr, status: "pending" });

      const notif = await notifService.createNotification({
        recipientId: tIdStr,
        actorId: fIdStr,
        type: "FOLLOW_REQUEST",
        entityId: fIdStr,
      });
      await emitNotification(io, tIdStr, notif);

      return res.json({ success: true, following: false, requested: true, followerCount: target.followersCount || 0 });

    } else {
      // ── PUBLIC: follow immediately ─────────────────────────────────────────
      await Follow.create({ followerId: fIdStr, followingId: tIdStr });

      const [followerCount, followingCount] = await Promise.all([
        Follow.countDocuments({ followingId: tIdStr }),
        Follow.countDocuments({ followerId: fIdStr }),
      ]);
      await Promise.all([
        User.findByIdAndUpdate(tIdStr, { $set: { followersCount: followerCount } }),
        User.findByIdAndUpdate(fIdStr, { $set: { followingCount } }),
      ]);

      // Invalidate redis sets
      const redis = require("../../config/redis");
      await Promise.all([
        redis.del(`followers:${tIdStr}`),
        redis.del(`following:${fIdStr}`),
      ]);

      const notif = await notifService.createNotification({
        recipientId: tIdStr,
        actorId: fIdStr,
        type: "FOLLOW",
        entityId: fIdStr,
      });
      await emitNotification(io, tIdStr, notif);

      store.toggleFollow(tIdStr, fIdStr);
      return res.json({ success: true, following: true, followerCount });
    }
  } catch (err) {
    next(err);
  }
};

// ─── Get Followers ─────────────────────────────────────────────────────────────
const getFollowers = async (req, res, next) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    const target = await User.findById(userId).select("_id isPrivate");
    if (!target) return res.status(404).json({ success: false, message: "User not found" });
    const viewerId = req.user?._id || req.user?.id;
    const canView =
      !target.isPrivate ||
      viewerId?.toString() === target._id.toString() ||
      (viewerId && (await Follow.exists({ followerId: viewerId, followingId: target._id })));
    if (!canView) return res.status(404).json({ success: false, message: "User not found" });
    const page = parseInt(req.query.page, 10) || 1;
    const followers = await followService.getFollowersList(userId, page);
    res.json({ success: true, followers });
  } catch (err) {
    next(err);
  }
};

// ─── Get Following ─────────────────────────────────────────────────────────────
const getFollowing = async (req, res, next) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    const target = await User.findById(userId).select("_id isPrivate");
    if (!target) return res.status(404).json({ success: false, message: "User not found" });
    const viewerId = req.user?._id || req.user?.id;
    const canView =
      !target.isPrivate ||
      viewerId?.toString() === target._id.toString() ||
      (viewerId && (await Follow.exists({ followerId: viewerId, followingId: target._id })));
    if (!canView) return res.status(404).json({ success: false, message: "User not found" });
    const page = parseInt(req.query.page, 10) || 1;
    const following = await followService.getFollowingList(userId, page);
    res.json({ success: true, following });
  } catch (err) {
    next(err);
  }
};

module.exports = { toggleFollow, getFollowers, getFollowing };
