import axiosInstance from '../../api/axios';

const BASE = '/admin';

export const adminLogin = (identity, password) =>
  axiosInstance.post(`${BASE}/login`, { identity, password }).then(r => r.data);

export const fetchOverview = (params) =>
  axiosInstance.get(`${BASE}/overview`, { params }).then(r => r.data);

export const fetchAnalytics = (params) =>
  axiosInstance.get(`${BASE}/analytics`, { params }).then(r => r.data);

export const fetchUsers = (params) =>
  axiosInstance.get(`${BASE}/users`, { params }).then(r => r.data);

export const fetchUser = (userId) =>
  axiosInstance.get(`${BASE}/users/${userId}`).then(r => r.data);

export const updateUserRole = (userId, adminRoles) =>
  axiosInstance.patch(`${BASE}/users/${userId}/role`, { adminRoles }).then(r => r.data);

export const suspendUser = (userId, reason, duration) =>
  axiosInstance.patch(`${BASE}/users/${userId}/suspend`, { reason, duration }).then(r => r.data);

export const restoreUser = (userId) =>
  axiosInstance.patch(`${BASE}/users/${userId}/restore`).then(r => r.data);

export const deleteUser = (userId) =>
  axiosInstance.delete(`${BASE}/users/${userId}`).then(r => r.data);

export const fetchPosts = (params) =>
  axiosInstance.get(`${BASE}/posts`, { params }).then(r => r.data);

export const deletePost = (postId) =>
  axiosInstance.delete(`${BASE}/posts/${postId}`).then(r => r.data);

export const restorePost = (postId) =>
  axiosInstance.patch(`${BASE}/posts/${postId}/restore`).then(r => r.data);

export const fetchComments = (params) =>
  axiosInstance.get(`${BASE}/comments`, { params }).then(r => r.data);

export const deleteComment = (commentId) =>
  axiosInstance.delete(`${BASE}/comments/${commentId}`).then(r => r.data);

export const fetchReports = (params) =>
  axiosInstance.get(`${BASE}/reports`, { params }).then(r => r.data);

export const updateReport = (reportId, data) =>
  axiosInstance.patch(`${BASE}/reports/${reportId}`, data).then(r => r.data);

export const fetchAuditLogs = (params) =>
  axiosInstance.get(`${BASE}/audit-logs`, { params }).then(r => r.data);

export const fetchSettings = () =>
  axiosInstance.get(`${BASE}/settings`).then(r => r.data);

export const updateSettings = (data) =>
  axiosInstance.patch(`${BASE}/settings`, data).then(r => r.data);
