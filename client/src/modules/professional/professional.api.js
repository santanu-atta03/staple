import api from "../../api/axios";

export const fetchCategories = async () => {
  const { data } = await api.get("/professional/categories");
  return data.categories || [];
};

export const switchAccountType = async (payload) => {
  const { data } = await api.post("/professional/switch-account", payload);
  return data;
};

export const updateProfessionalProfile = async (payload) => {
  const { data } = await api.patch("/professional/profile", payload);
  return data;
};

export const recordProfileTelemetry = async (creatorId, eventType, buttonType = "") => {
  const { data } = await api.post(`/professional/telemetry/${creatorId}`, {
    eventType,
    buttonType,
  });
  return data;
};

export const fetchAnalyticsOverview = async (range = "7d") => {
  const { data } = await api.get("/professional/analytics/overview", { params: { range } });
  return data.overview;
};

export const fetchAnalyticsTimeseries = async (range = "7d") => {
  const { data } = await api.get("/professional/analytics/timeseries", { params: { range } });
  return data.series || [];
};

export const fetchTopContent = async (params = {}) => {
  const { data } = await api.get("/professional/analytics/top-content", { params });
  return data.items || [];
};

export const fetchAudienceInsights = async () => {
  const { data } = await api.get("/professional/analytics/audience");
  return data.audience;
};

export const fetchVerificationStatus = async () => {
  const { data } = await api.get("/verification/status");
  return data;
};

export const applyForVerification = async (payload) => {
  const { data } = await api.post("/verification/apply", payload);
  return data.request;
};

export const withdrawVerification = async (requestId) => {
  const { data } = await api.delete(`/verification/withdraw/${requestId}`);
  return data.request;
};

export const adminFetchVerificationRequests = async (params = {}) => {
  const { data } = await api.get("/admin/verification/requests", { params });
  return data;
};

export const adminReviewVerificationRequest = async (requestId, payload) => {
  const { data } = await api.patch(`/admin/verification/requests/${requestId}/review`, payload);
  return data;
};

export const adminRevokeVerification = async (userId, revocationReason) => {
  const { data } = await api.patch(`/admin/verification/users/${userId}/revoke`, {
    revocationReason,
  });
  return data;
};
