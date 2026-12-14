import api from "../../api/axios";

// ─── Notification Feed ────────────────────────────────────────────────────────
export const fetchNotifications = async (tab = "all", before = null) => {
  const params = new URLSearchParams({ tab });
  if (before) params.append("before", before);
  const { data } = await api.get(`/notifications?${params}`);
  return data;
};

export const fetchUnreadCount = async () => {
  const { data } = await api.get("/notifications/unread-count");
  return data.unreadCount || 0;
};

export const markAllNotificationsRead = async () => {
  const { data } = await api.patch("/notifications/read-all");
  return data;
};

export const markNotificationRead = async (id) => {
  const { data } = await api.patch(`/notifications/${id}/read`);
  return data;
};

export const deleteNotification = async (id) => {
  const { data } = await api.delete(`/notifications/${id}`);
  return data;
};

export const clearAllNotifications = async () => {
  const { data } = await api.delete("/notifications");
  return data;
};

// ─── Follow Request Response (from notification) ──────────────────────────────
// action = "accept" | "reject"
export const respondFollowRequestFromNotif = async (notifId, action) => {
  const { data } = await api.post(`/notifications/${notifId}/follow-request/${action}`);
  return data;
};

// ─── Sidebar ──────────────────────────────────────────────────────────────────
export const fetchNotificationSidebar = async () => {
  const { data } = await api.get("/notifications/sidebar");
  return data;
};

// ─── Notification Preferences ─────────────────────────────────────────────────
export const fetchNotifPrefs = async () => {
  const { data } = await api.get("/notifications/prefs");
  return data.prefs;
};

export const updateNotifPrefs = async (prefs) => {
  const { data } = await api.patch("/notifications/prefs", prefs);
  return data.prefs;
};

// ─── Phase 28: Channel Matrix, Push Devices & Seen Sync ───────────────────────
export const markNotificationsSeen = async () => {
  const { data } = await api.patch("/notifications/mark-seen");
  return data;
};

export const fetchNotificationPreferences = async () => {
  const { data } = await api.get("/notifications/preferences");
  return data.preferences;
};

export const updateNotificationPreferences = async (payload) => {
  const { data } = await api.patch("/notifications/preferences", payload);
  return data.preferences;
};

export const fetchPushDevices = async () => {
  const { data } = await api.get("/notifications/push/devices");
  return data.devices || [];
};

export const removePushDevice = async (endpoint) => {
  const { data } = await api.delete("/notifications/push/unsubscribe", {
    data: { endpoint },
  });
  return data;
};

export const sendTestPushNotification = async () => {
  const { data } = await api.post("/notifications/push/test");
  return data;
};
