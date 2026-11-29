// Admin controller
const User = require('../../modules/users/user.model');

const User = require('../../modules/users/user.model');

// Admin login - only users with adminRoles or role 'admin' can log in
const login = async (req, res) => {
  try {
    // Reuse existing login logic
    const { identity, password } = req.body;
    const result = await authService.loginUser(identity, password, {});
    // Verify admin privileges
    const user = await User.findById(result.user.id).select('adminRoles role');
    const isAdmin = (user.role === 'admin') || (Array.isArray(user.adminRoles) && user.adminRoles.length > 0);
    if (!isAdmin) {
      return res.status(403).json({ success: false, message: 'Forbidden: not an admin user' });
    }
    // Return tokens same as normal login
    return res.status(200).json({
      success: true,
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    });
  } catch (error) {
    const status = error.status || 500;
    return res.status(status).json({ success: false, message: error.message || 'Admin login failed' });
  }
};

// Overview placeholder – returns basic counts
const Post = require('../../modules/posts/post.model');
const Comment = require('../../modules/comments/comment.model');
const Message = require('../../modules/messages/message.model');
const Notification = require('../../modules/notifications/notification.model');
const Report = require('../../modules/reports/report.model'); // if exists, else ignore

const overview = async (req, res) => {
  try {
    const [userCount, postCount, commentCount, messageCount, notifCount] = await Promise.all([
      User.countDocuments({}),
      Post.countDocuments({}),
      Comment.countDocuments({}),
      Message.countDocuments({}),
      Notification.countDocuments({}),
    ]);
    return res.status(200).json({
      success: true,
      data: { users: userCount, posts: postCount, comments: commentCount, messages: messageCount, notifications: notifCount },
    });
  } catch (err) {
    console.error('Admin overview error', err);
    return res.status(500).json({ success: false, message: 'Failed to fetch overview' });
  }
};

module.exports = { login, overview };

