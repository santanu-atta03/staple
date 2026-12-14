import api from "../../api/axios";

export const fetch2FAStatus = async () => {
  const { data } = await api.get("/security/2fa/status");
  return data;
};

export const setup2FA = async (password) => {
  const { data } = await api.post("/security/2fa/setup", { password });
  return data;
};

export const verifySetup2FA = async (code) => {
  const { data } = await api.post("/security/2fa/verify-setup", { code });
  return data;
};

export const challenge2FA = async ({ preAuthToken, code, rememberMe = true }) => {
  const { data } = await api.post("/security/2fa/challenge", {
    preAuthToken,
    code,
    rememberMe,
  });
  return data;
};

export const regenerateBackupCodes = async (password, code) => {
  const { data } = await api.post("/security/2fa/regenerate-backup-codes", {
    password,
    code,
  });
  return data.backupCodes || [];
};

export const disable2FA = async (password, code) => {
  const { data } = await api.post("/security/2fa/disable", { password, code });
  return data;
};

export const fetchActiveSessions = async () => {
  const { data } = await api.get("/security/sessions");
  return data.sessions || [];
};

export const revokeSession = async (sessionId) => {
  const { data } = await api.delete(`/security/sessions/${sessionId}`);
  return data;
};

export const revokeAllOtherSessions = async () => {
  const { data } = await api.delete("/security/sessions");
  return data;
};

export const fetchSecurityAuditLogs = async (cursor = null) => {
  const { data } = await api.get("/security/audit-logs", {
    params: { cursor: cursor || undefined, limit: 20 },
  });
  return data;
};

export const fetchHiddenWords = async () => {
  const { data } = await api.get("/security/hidden-words");
  return data.hiddenWords || [];
};

export const updateHiddenWords = async (hiddenWords) => {
  const { data } = await api.put("/security/hidden-words", { hiddenWords });
  return data.hiddenWords || [];
};

export const submitContentReport = async (payload) => {
  const { data } = await api.post("/reports", payload);
  return data.report;
};

export const adminFetchModerationReports = async (params = {}) => {
  const { data } = await api.get("/admin/moderation/reports", { params });
  return data;
};

export const adminResolveModerationReport = async (reportId, payload) => {
  const { data } = await api.patch(
    `/admin/moderation/reports/${reportId}/resolve`,
    payload
  );
  return data.report;
};

export const adminFetchBlocklist = async () => {
  const { data } = await api.get("/admin/moderation/blocklist");
  return data.items || [];
};

export const adminAddBlocklistEntry = async (payload) => {
  const { data } = await api.post("/admin/moderation/blocklist", payload);
  return data.entry;
};

export const adminRemoveBlocklistEntry = async (id) => {
  const { data } = await api.delete(`/admin/moderation/blocklist/${id}`);
  return data;
};
