'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');
const authenticate = require('../middleware/auth.middleware');
const { createAdminAuth } = require('../middleware/adminAuth.middleware');
const ctrl = require('../modules/admin/adminController');

const router = express.Router();

const adminLoginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20 });

// Role shorthand constants
const ALL_ADMIN = ['SuperAdmin', 'Admin', 'Moderator', 'Support', 'AnalyticsViewer'];
const MANAGE_CONTENT = ['SuperAdmin', 'Admin', 'Moderator'];
const MANAGE_USERS = ['SuperAdmin', 'Admin', 'Moderator'];
const SUPER_ADMIN_ONLY = ['SuperAdmin'];
const ANALYTICS_ROLES = ['SuperAdmin', 'Admin', 'AnalyticsViewer'];

// Public admin login (rate limited)
router.post('/login', adminLoginLimiter, ctrl.login);

// All routes below require auth + at least one admin role
router.use(authenticate, createAdminAuth(ALL_ADMIN));

// Overview & analytics
router.get('/overview', ctrl.overview);
router.get('/analytics', createAdminAuth(ANALYTICS_ROLES), ctrl.getAnalytics);
router.get('/audit-logs', createAdminAuth(['SuperAdmin', 'AnalyticsViewer']), ctrl.getAuditLogs);

// User management
router.get('/users', ctrl.getUsers);
router.get('/users/:userId', ctrl.getUser);
router.patch('/users/:userId/role', createAdminAuth(SUPER_ADMIN_ONLY), ctrl.updateUserRole);
router.patch('/users/:userId/suspend', createAdminAuth(MANAGE_USERS), ctrl.suspendUser);
router.patch('/users/:userId/restore', createAdminAuth(MANAGE_USERS), ctrl.restoreUser);
router.delete('/users/:userId', createAdminAuth(['SuperAdmin', 'Admin']), ctrl.deleteUser);

// Post management
router.get('/posts', ctrl.getPosts);
router.delete('/posts/:postId', createAdminAuth(MANAGE_CONTENT), ctrl.deletePost);
router.patch('/posts/:postId/restore', createAdminAuth(MANAGE_CONTENT), ctrl.restorePost);

// Comment management
router.get('/comments', ctrl.getComments);
router.delete('/comments/:commentId', createAdminAuth(MANAGE_CONTENT), ctrl.deleteComment);
router.patch('/comments/:commentId/restore', createAdminAuth(MANAGE_CONTENT), ctrl.restoreComment);

// Reports
router.get('/reports', ctrl.getReports);
router.get('/reports/:reportId', ctrl.getReport);
router.patch('/reports/:reportId', createAdminAuth(MANAGE_CONTENT), ctrl.updateReport);

// Platform settings
router.get('/settings', ctrl.getSettings);
router.patch('/settings', createAdminAuth(SUPER_ADMIN_ONLY), ctrl.updateSettings);

module.exports = router;
