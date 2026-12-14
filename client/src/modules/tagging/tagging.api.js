import api from "../../api/axios";

export const autocompleteHashtags = async (q = "", limit = 8, signal) => {
  const { data } = await api.get("/hashtags/autocomplete", {
    params: { q, limit },
    signal,
  });
  return data.hashtags || [];
};

export const fetchTrendingHashtags = async (limit = 15, category = "") => {
  const { data } = await api.get("/hashtags/trending", {
    params: { limit, category },
  });
  return data.hashtags || [];
};

export const fetchHashtagOverview = async (tag) => {
  const clean = String(tag || "").replace(/^#+/, "");
  const { data } = await api.get(`/hashtags/${encodeURIComponent(clean)}/overview`);
  return data.hashtag;
};

export const fetchHashtagPosts = async (tag, { sort = "top", cursor = null, limit = 20 } = {}) => {
  const clean = String(tag || "").replace(/^#+/, "");
  const { data } = await api.get(`/hashtags/${encodeURIComponent(clean)}/posts`, {
    params: { sort, cursor: cursor || undefined, limit },
  });
  return { items: data.items || [], nextCursor: data.nextCursor || null };
};

export const fetchHashtagReels = async (tag, { sort = "top", cursor = null, limit = 20 } = {}) => {
  const clean = String(tag || "").replace(/^#+/, "");
  const { data } = await api.get(`/hashtags/${encodeURIComponent(clean)}/reels`, {
    params: { sort, cursor: cursor || undefined, limit },
  });
  return { items: data.items || [], nextCursor: data.nextCursor || null };
};

export const autocompleteMentions = async (q = "", limit = 8, signal) => {
  const { data } = await api.get("/mentions/autocomplete", {
    params: { q, limit },
    signal,
  });
  return data.users || [];
};

export const fetchMediaTags = async (targetType, targetId) => {
  const { data } = await api.get(`/tags/target/${targetType}/${targetId}`);
  return data.tags || [];
};

export const addMediaTag = async (targetType, targetId, payload) => {
  const { data } = await api.post(`/tags/target/${targetType}/${targetId}`, payload);
  return data.tag;
};

export const removeMediaTag = async (tagId) => {
  const { data } = await api.delete(`/tags/${tagId}`);
  return data;
};

export const fetchPendingTags = async () => {
  const { data } = await api.get("/tags/me/pending");
  return data.tags || [];
};

export const updateTagApproval = async (tagId, status) => {
  const { data } = await api.patch(`/tags/${tagId}/approval`, { status });
  return data.tag;
};

export const updateTagProfileVisibility = async (tagId, showOnProfile) => {
  const { data } = await api.patch(`/tags/${tagId}/profile-visibility`, {
    showOnProfile,
  });
  return data.tag;
};

export const fetchUserTaggedMedia = async (userId, { cursor = null, limit = 20 } = {}) => {
  const { data } = await api.get(`/users/${userId}/tagged-media`, {
    params: { cursor: cursor || undefined, limit },
  });
  return { items: data.items || [], nextCursor: data.nextCursor || null };
};

export const updateMyTagSettings = async (payload) => {
  const { data } = await api.patch("/users/me/tag-settings", payload);
  return data.settings;
};
