'use strict';

/**
 * Admin Controller — complete implementation for all admin API endpoints.
 * CommonJS module. No secrets hardcoded.
 */

const mongoose = require('mongoose');
const User = require('../users/user.model');
const Post = require('../posts/post.model');
const Comment = require('../comments/comment.model');
const Story = require('../stories/story.model');
const Like = require('../likes/like.model');
const Conversation = require('../messages/conversation.model');
const Report = require('../users/report.model');
const AdminActionLog = require('./adminActionLog.model');
const PlatformSettings = require('./platformSettings.model');
const authService = require('../auth/auth.service');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const VALID_ADMIN_ROLES = ['SuperAdmin', 'Admin', 'Moderator', 'Support', 'AnalyticsViewer'];

const ok = (res, data, status = 200) => res.status(status).json({ success: true, ...data });
const fail = (res, message, status = 500) => res.status(status).json({ success: false, message });
const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const canViewEmail = (user) => {
  const roles = user?.adminRoles || [];
  return roles.includes('SuperAdmin') || roles.includes('Admin');
};

/** Build a date range filter from query params */
function buildDateFilter(query) {
  const { range = '30d', from, to } = query;
  const now = new Date();
  let dateFrom;
  if (range === 'custom' && from) {
    dateFrom = new Date(from);
  } else if (range === 'today') {
    dateFrom = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  } else if (range === '7d') {
    dateFrom = new Date(now - 7 * 24 * 3600 * 1000);
  } else if (range === '90d') {
    dateFrom = new Date(now - 90 * 24 * 3600 * 1000);
  } else {
    // default 30d
    dateFrom = new Date(now - 30 * 24 * 3600 * 1000);
  }
  const dateTo = (range === 'custom' && to) ? new Date(to) : now;
  return { dateFrom, dateTo };
}

/** Write an immutable audit log entry */
async function logAction(adminId, action, targetId, details = {}, req = {}) {
  try {
    await AdminActionLog.create({
      adminId,
      action,
      targetId: targetId || undefined,
      details,
      ipAddress: req.ip || '',
      userAgent: (req.headers && req.headers['user-agent']) || '',
    });
  } catch (err) {
    console.error('Failed to write audit log:', err.message);
  }
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

const login = async (req, res) => {
  try {
    const { identity, password } = req.body;
    if (!identity || !password) {
      return fail(res, 'identity and password are required', 400);
    }
    const meta = {
      userAgent: req.headers['user-agent'] || '',
      ipAddress: req.ip || '',
    };
    const result = await authService.loginUser(identity, password, meta);

    // Verify admin privileges
    const adminUser = await User.findById(result.user.id).select('role adminRoles isSuspended');
    if (!adminUser) {
      return fail(res, 'User not found', 404);
    }
    const isAdmin = adminUser.role === 'admin' ||
      (Array.isArray(adminUser.adminRoles) && adminUser.adminRoles.length > 0);
    if (!isAdmin) {
      return fail(res, 'Forbidden: not an admin user', 403);
    }
    if (adminUser.isSuspended) {
      return fail(res, 'Forbidden: account is suspended', 403);
    }

    return ok(res, {
      user: {
        ...result.user,
        role: adminUser.role,
        adminRoles: adminUser.adminRoles || [],
      },
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    });
  } catch (err) {
    const status = err.status || 500;
    return fail(res, err.message || 'Admin login failed', status);
  }
};

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

const overview = async (req, res) => {
  try {
    const { dateFrom } = buildDateFilter(req.query);

    const [
      totalUsers,
      activeUsers,
      suspendedUsers,
      newUsers,
      totalPosts,
      activePosts,
      totalStories,
      activeStories,
      totalComments,
      totalLikes,
      totalConversations,
      totalReports,
      pendingReports,
    ] = await Promise.all([
      User.countDocuments({}),
      User.countDocuments({ isActive: true, isSuspended: { $ne: true }, deletedAt: null }),
      User.countDocuments({ isSuspended: true }),
      User.countDocuments({ createdAt: { $gte: dateFrom } }),
      Post.countDocuments({}),
      Post.countDocuments({ isDeleted: { $ne: true } }),
      Story.countDocuments({}),
      Story.countDocuments({ isActive: true }),
      Comment.countDocuments({ isDeleted: { $ne: true } }),
      Like.countDocuments({}),
      Conversation.countDocuments({}),
      Report.countDocuments({}),
      Report.countDocuments({ status: 'open' }),
    ]);

    return ok(res, {
      data: {
        totalUsers,
        activeUsers,
        suspendedUsers,
        newUsers,
        totalPosts,
        activePosts,
        totalStories,
        activeStories,
        totalComments,
        totalLikes,
        totalConversations,
        totalReports,
        pendingReports,
      },
    });
  } catch (err) {
    console.error('Admin overview error', err);
    return fail(res, 'Failed to fetch overview');
  }
};

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

const getUsers = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      search = '',
      status = '',
      role = '',
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const filter = {};

    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      filter.$or = canViewEmail(req.user)
        ? [{ username: regex }, { fullName: regex }, { email: regex }]
        : [{ username: regex }, { fullName: regex }];
    }

    if (status === 'suspended') {
      filter.isSuspended = true;
    } else if (status === 'active') {
      filter.isSuspended = false;
      filter.isActive = true;
    } else if (status === 'deleted') {
      filter.deletedAt = { $ne: null };
    }

    if (role) {
      filter.adminRoles = role; // matches if array contains the role
    }

    const sort = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };

    const userFields = canViewEmail(req.user)
      ? '_id username fullName avatar email role adminRoles isSuspended isActive createdAt lastLoginAt'
      : '_id username fullName avatar role adminRoles isSuspended isActive createdAt lastLoginAt';

    const [users, total] = await Promise.all([
      User.find(filter)
        .select(userFields)
        .sort(sort)
        .skip(skip)
        .limit(limitNum)
        .lean(),
      User.countDocuments(filter),
    ]);

    return ok(res, {
      users,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum),
    });
  } catch (err) {
    console.error('getUsers error', err);
    return fail(res, 'Failed to fetch users');
  }
};

const getUser = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return fail(res, 'Invalid user ID', 400);
    }

    const Follow = require('../follows/follow.model');

    const excludeFields = canViewEmail(req.user)
      ? '-passwordHash -googleSubject -appleSubject'
      : '-passwordHash -googleSubject -appleSubject -email';

    const [user, postCount, followerCount, followingCount] = await Promise.all([
      User.findById(userId)
        .select(excludeFields)
        .lean(),
      Post.countDocuments({ authorId: userId, isDeleted: { $ne: true } }),
      Follow.countDocuments({ followingId: userId }),
      Follow.countDocuments({ followerId: userId }),
    ]);

    if (!user) return fail(res, 'User not found', 404);

    return ok(res, { user: { ...user, postCount, followerCount, followingCount } });
  } catch (err) {
    console.error('getUser error', err);
    return fail(res, 'Failed to fetch user');
  }
};

const updateUserRole = async (req, res) => {
  try {
    const { userId } = req.params;
    const adminId = req.user._id || req.user.id;

    if (!mongoose.isValidObjectId(userId)) {
      return fail(res, 'Invalid user ID', 400);
    }
    if (userId === adminId.toString()) {
      return fail(res, 'Cannot change your own roles', 400);
    }

    const { adminRoles } = req.body;
    if (!Array.isArray(adminRoles)) {
      return fail(res, 'adminRoles must be an array', 400);
    }
    for (const r of adminRoles) {
      if (!VALID_ADMIN_ROLES.includes(r)) {
        return fail(res, `Invalid role: ${r}`, 400);
      }
    }

    const user = await User.findById(userId);
    if (!user) return fail(res, 'User not found', 404);

    user.adminRoles = adminRoles;
    if (adminRoles.length > 0 && user.role !== 'admin') {
      user.role = 'admin';
    } else if (adminRoles.length === 0 && user.role === 'admin') {
      user.role = 'user';
    }
    await user.save();

    await logAction(adminId, 'updateUserRole', userId, { adminRoles }, req);

    return ok(res, { user: { _id: user._id, username: user.username, role: user.role, adminRoles: user.adminRoles } });
  } catch (err) {
    console.error('updateUserRole error', err);
    return fail(res, 'Failed to update user role');
  }
};

const suspendUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const adminId = req.user._id || req.user.id;

    if (!mongoose.isValidObjectId(userId)) {
      return fail(res, 'Invalid user ID', 400);
    }
    if (userId === adminId.toString()) {
      return fail(res, 'Cannot suspend yourself', 400);
    }

    const { reason = '', duration = 0 } = req.body;

    const user = await User.findById(userId);
    if (!user) return fail(res, 'User not found', 404);
    if (user.isSuspended) return fail(res, 'User is already suspended', 400);

    user.isSuspended = true;
    await user.save();

    await logAction(adminId, 'suspendUser', userId, { reason, duration }, req);

    return ok(res, { message: 'User suspended', userId });
  } catch (err) {
    console.error('suspendUser error', err);
    return fail(res, 'Failed to suspend user');
  }
};

const restoreUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const adminId = req.user._id || req.user.id;

    if (!mongoose.isValidObjectId(userId)) {
      return fail(res, 'Invalid user ID', 400);
    }

    const user = await User.findById(userId);
    if (!user) return fail(res, 'User not found', 404);

    user.isSuspended = false;
    await user.save();

    await logAction(adminId, 'restoreUser', userId, {}, req);

    return ok(res, { message: 'User restored', userId });
  } catch (err) {
    console.error('restoreUser error', err);
    return fail(res, 'Failed to restore user');
  }
};

const deleteUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const adminId = req.user._id || req.user.id;

    if (!mongoose.isValidObjectId(userId)) {
      return fail(res, 'Invalid user ID', 400);
    }
    if (userId === adminId.toString()) {
      return fail(res, 'Cannot delete yourself', 400);
    }

    const user = await User.findById(userId);
    if (!user) return fail(res, 'User not found', 404);
    if (user.deletedAt) return fail(res, 'User is already deleted', 400);

    user.deletedAt = new Date();
    user.isActive = false;
    await user.save();

    await logAction(adminId, 'deleteUser', userId, { username: user.username }, req);

    return ok(res, { message: 'User soft-deleted', userId });
  } catch (err) {
    console.error('deleteUser error', err);
    return fail(res, 'Failed to delete user');
  }
};

// ---------------------------------------------------------------------------
// Posts
// ---------------------------------------------------------------------------

const getPosts = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      search = '',
      status = '',
      authorId = '',
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const filter = {};
    if (search) {
      filter.content = new RegExp(escapeRegex(search), 'i');
    }
    if (status === 'deleted') {
      filter.isDeleted = true;
    } else if (status === 'active') {
      filter.isDeleted = { $ne: true };
    } else if (status === 'hidden') {
      filter.isHidden = true;
    }
    if (authorId && mongoose.isValidObjectId(authorId)) {
      filter.authorId = authorId;
    }

    const sort = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };

    const [posts, total] = await Promise.all([
      Post.find(filter)
        .populate('authorId', 'username avatar fullName')
        .sort(sort)
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Post.countDocuments(filter),
    ]);

    return ok(res, { posts, total, page: pageNum, totalPages: Math.ceil(total / limitNum) });
  } catch (err) {
    console.error('getPosts error', err);
    return fail(res, 'Failed to fetch posts');
  }
};

const deletePost = async (req, res) => {
  try {
    const { postId } = req.params;
    const adminId = req.user._id || req.user.id;

    if (!mongoose.isValidObjectId(postId)) return fail(res, 'Invalid post ID', 400);

    const post = await Post.findById(postId);
    if (!post) return fail(res, 'Post not found', 404);

    post.isDeleted = true;
    await post.save();

    await logAction(adminId, 'deletePost', postId, {}, req);
    return ok(res, { message: 'Post deleted', postId });
  } catch (err) {
    console.error('deletePost error', err);
    return fail(res, 'Failed to delete post');
  }
};

const restorePost = async (req, res) => {
  try {
    const { postId } = req.params;
    const adminId = req.user._id || req.user.id;

    if (!mongoose.isValidObjectId(postId)) return fail(res, 'Invalid post ID', 400);

    const post = await Post.findById(postId);
    if (!post) return fail(res, 'Post not found', 404);

    post.isDeleted = false;
    await post.save();

    await logAction(adminId, 'restorePost', postId, {}, req);
    return ok(res, { message: 'Post restored', postId });
  } catch (err) {
    console.error('restorePost error', err);
    return fail(res, 'Failed to restore post');
  }
};

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

const getComments = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      search = '',
      status = '',
      postId = '',
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const filter = {};
    if (search) filter.content = new RegExp(escapeRegex(search), 'i');
    if (status === 'deleted') filter.isDeleted = true;
    else if (status === 'active') filter.isDeleted = { $ne: true };
    else if (status === 'hidden') filter.isHidden = true;
    if (postId && mongoose.isValidObjectId(postId)) filter.postId = postId;

    const sort = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };

    const [comments, total] = await Promise.all([
      Comment.find(filter)
        .populate('userId', 'username avatar fullName')
        .sort(sort)
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Comment.countDocuments(filter),
    ]);

    return ok(res, { comments, total, page: pageNum, totalPages: Math.ceil(total / limitNum) });
  } catch (err) {
    console.error('getComments error', err);
    return fail(res, 'Failed to fetch comments');
  }
};

const deleteComment = async (req, res) => {
  try {
    const { commentId } = req.params;
    const adminId = req.user._id || req.user.id;

    if (!mongoose.isValidObjectId(commentId)) return fail(res, 'Invalid comment ID', 400);

    const comment = await Comment.findById(commentId);
    if (!comment) return fail(res, 'Comment not found', 404);

    comment.isDeleted = true;
    await comment.save();

    await logAction(adminId, 'deleteComment', commentId, {}, req);
    return ok(res, { message: 'Comment deleted', commentId });
  } catch (err) {
    console.error('deleteComment error', err);
    return fail(res, 'Failed to delete comment');
  }
};

const restoreComment = async (req, res) => {
  try {
    const { commentId } = req.params;
    const adminId = req.user._id || req.user.id;

    if (!mongoose.isValidObjectId(commentId)) return fail(res, 'Invalid comment ID', 400);

    const comment = await Comment.findById(commentId);
    if (!comment) return fail(res, 'Comment not found', 404);

    comment.isDeleted = false;
    await comment.save();

    await logAction(adminId, 'restoreComment', commentId, {}, req);
    return ok(res, { message: 'Comment restored', commentId });
  } catch (err) {
    console.error('restoreComment error', err);
    return fail(res, 'Failed to restore comment');
  }
};

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

const getReports = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      status = '',
      targetType = '',
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const filter = {};
    if (status) filter.status = status;
    if (targetType) filter.targetType = targetType;

    const sort = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };

    const [reports, total] = await Promise.all([
      Report.find(filter)
        .populate('reporterId', 'username avatar fullName')
        .sort(sort)
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Report.countDocuments(filter),
    ]);

    return ok(res, { reports, total, page: pageNum, totalPages: Math.ceil(total / limitNum) });
  } catch (err) {
    console.error('getReports error', err);
    return fail(res, 'Failed to fetch reports');
  }
};

const getReport = async (req, res) => {
  try {
    const { reportId } = req.params;
    if (!mongoose.isValidObjectId(reportId)) return fail(res, 'Invalid report ID', 400);

    const report = await Report.findById(reportId)
      .populate('reporterId', 'username avatar fullName email')
      .lean();
    if (!report) return fail(res, 'Report not found', 404);

    // Dynamically populate target
    let target = null;
    try {
      if (report.targetType === 'user') {
        target = await User.findById(report.targetId).select('username avatar fullName email').lean();
      } else if (report.targetType === 'post') {
        target = await Post.findById(report.targetId).populate('authorId', 'username avatar').lean();
      } else if (report.targetType === 'comment') {
        target = await Comment.findById(report.targetId).populate('userId', 'username avatar').lean();
      }
    } catch (_) {
      // non-critical
    }

    return ok(res, { report: { ...report, target } });
  } catch (err) {
    console.error('getReport error', err);
    return fail(res, 'Failed to fetch report');
  }
};

const updateReport = async (req, res) => {
  try {
    const { reportId } = req.params;
    const adminId = req.user._id || req.user.id;

    if (!mongoose.isValidObjectId(reportId)) return fail(res, 'Invalid report ID', 400);

    const { status, assignedTo, internalNote } = req.body;

    const allowedStatuses = ['open', 'reviewed', 'resolved', 'dismissed', 'escalated'];
    if (status && !allowedStatuses.includes(status)) {
      return fail(res, `Invalid status. Must be one of: ${allowedStatuses.join(', ')}`, 400);
    }

    const updatePayload = { moderatorId: adminId };
    if (status) updatePayload.status = status;
    if (status === 'resolved') updatePayload.resolvedAt = new Date();
    if (assignedTo !== undefined) updatePayload.assignedTo = assignedTo;
    if (internalNote !== undefined) updatePayload.internalNote = internalNote;

    const report = await Report.findByIdAndUpdate(
      reportId,
      { $set: updatePayload },
      { new: true }
    );
    if (!report) return fail(res, 'Report not found', 404);

    await logAction(adminId, 'updateReport', reportId, { status, internalNote }, req);

    return ok(res, { report });
  } catch (err) {
    console.error('updateReport error', err);
    return fail(res, 'Failed to update report');
  }
};

// ---------------------------------------------------------------------------
// Audit Logs
// ---------------------------------------------------------------------------

const getAuditLogs = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      adminId: filterAdminId = '',
      action: filterAction = '',
      from = '',
      to = '',
      sortOrder = 'desc',
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const filter = {};
    if (filterAdminId && mongoose.isValidObjectId(filterAdminId)) {
      filter.adminId = filterAdminId;
    }
    if (filterAction) filter.action = filterAction;
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = new Date(from);
      if (to) filter.createdAt.$lte = new Date(to);
    }

    const sort = { createdAt: sortOrder === 'asc' ? 1 : -1 };

    const [logs, total] = await Promise.all([
      AdminActionLog.find(filter)
        .populate('adminId', 'username avatar fullName')
        .sort(sort)
        .skip(skip)
        .limit(limitNum)
        .lean(),
      AdminActionLog.countDocuments(filter),
    ]);

    return ok(res, { logs, total, page: pageNum, totalPages: Math.ceil(total / limitNum) });
  } catch (err) {
    console.error('getAuditLogs error', err);
    return fail(res, 'Failed to fetch audit logs');
  }
};

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

const getAnalytics = async (req, res) => {
  try {
    const { metric = 'registrations', range = '30d' } = req.query;

    const now = new Date();
    let dateFrom;
    if (range === '7d') dateFrom = new Date(now - 7 * 24 * 3600 * 1000);
    else if (range === '90d') dateFrom = new Date(now - 90 * 24 * 3600 * 1000);
    else dateFrom = new Date(now - 30 * 24 * 3600 * 1000); // 30d default

    const dateFormat = '%Y-%m-%d';
    const dateGroup = { $dateToString: { format: dateFormat, date: '$createdAt' } };

    let pipeline;

    if (metric === 'registrations') {
      pipeline = [
        { $match: { createdAt: { $gte: dateFrom } } },
        { $group: { _id: dateGroup, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, date: '$_id', count: 1 } },
      ];
      const data = await User.aggregate(pipeline);
      return ok(res, { metric, range, data });
    }

    if (metric === 'posts') {
      pipeline = [
        { $match: { createdAt: { $gte: dateFrom }, isDeleted: { $ne: true } } },
        { $group: { _id: dateGroup, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, date: '$_id', count: 1 } },
      ];
      const data = await Post.aggregate(pipeline);
      return ok(res, { metric, range, data });
    }

    if (metric === 'stories') {
      pipeline = [
        { $match: { createdAt: { $gte: dateFrom } } },
        { $group: { _id: dateGroup, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, date: '$_id', count: 1 } },
      ];
      const data = await Story.aggregate(pipeline);
      return ok(res, { metric, range, data });
    }

    if (metric === 'reports') {
      pipeline = [
        { $match: { createdAt: { $gte: dateFrom } } },
        { $group: { _id: dateGroup, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, date: '$_id', count: 1 } },
      ];
      const data = await Report.aggregate(pipeline);
      return ok(res, { metric, range, data });
    }

    if (metric === 'dau') {
      // Daily Active Users: group lastLoginAt by date
      pipeline = [
        { $match: { lastLoginAt: { $gte: dateFrom } } },
        {
          $group: {
            _id: { $dateToString: { format: dateFormat, date: '$lastLoginAt' } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, date: '$_id', count: 1 } },
      ];
      const data = await User.aggregate(pipeline);
      return ok(res, { metric, range, data });
    }

    return fail(res, `Unknown metric: ${metric}. Valid: registrations, dau, posts, stories, reports`, 400);
  } catch (err) {
    console.error('getAnalytics error', err);
    return fail(res, 'Failed to fetch analytics');
  }
};

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

const getSettings = async (req, res) => {
  try {
    let settings = await PlatformSettings.findOne({}).lean();
    if (!settings) {
      // Create singleton default
      const created = await PlatformSettings.create({});
      settings = created.toObject();
    }
    return ok(res, { settings });
  } catch (err) {
    console.error('getSettings error', err);
    return fail(res, 'Failed to fetch settings');
  }
};

const updateSettings = async (req, res) => {
  try {
    const adminId = req.user._id || req.user.id;
    const allowed = [
      'registrationEnabled', 'maintenanceMode', 'uploadMaxSizeMB',
      'announcement', 'verificationEnabled', 'allowMessagesFrom', 'maxPostMediaFiles',
    ];
    const updates = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }

    let settings = await PlatformSettings.findOneAndUpdate(
      {},
      { $set: updates },
      { new: true, upsert: true }
    );

    await logAction(adminId, 'updateSettings', null, updates, req);
    return ok(res, { settings });
  } catch (err) {
    console.error('updateSettings error', err);
    return fail(res, 'Failed to update settings');
  }
};

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

module.exports = {
  login,
  overview,
  getUsers,
  getUser,
  updateUserRole,
  suspendUser,
  restoreUser,
  deleteUser,
  getPosts,
  deletePost,
  restorePost,
  getComments,
  deleteComment,
  restoreComment,
  getReports,
  getReport,
  updateReport,
  getAuditLogs,
  getAnalytics,
  getSettings,
  updateSettings,
};
