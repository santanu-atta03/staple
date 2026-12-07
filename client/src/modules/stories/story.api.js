import api from "../../api/axios";

// ─── Tray & own stories ───────────────────────────────────────────────────────
export const fetchStoriesTray = async () => {
  const { data } = await api.get("/stories/tray");
  return data.tray || [];
};

export const fetchMyStories = async () => {
  const { data } = await api.get("/stories/mine");
  return data.stories || [];
};

// ─── Create story (multi-slide) ───────────────────────────────────────────────
export const createStory = async ({ slides, audience = "followers", allowReplies = "everyone", hiddenFrom = [] }) => {
  const { data } = await api.post("/stories", { slides, audience, allowReplies, hiddenFrom });
  return data.story;
};

// ─── Legacy single-slide create (backward compat for StoryUploadModal) ────────
export const uploadNewStory = async ({ caption, mediaUrl, mediaType = "image" }) => {
  const { data } = await api.post("/stories", { caption, mediaUrl, mediaType });
  return data.story;
};

// ─── View tracking ────────────────────────────────────────────────────────────
export const markStoryViewed = async (storyId, slideIndex = 0) => {
  const { data } = await api.post(`/stories/${storyId}/view`, { slideIndex });
  return data;
};

// ─── Delete story ─────────────────────────────────────────────────────────────
export const deleteStory = async (storyId) => {
  const { data } = await api.delete(`/stories/${storyId}`);
  return data;
};

// ─── Viewer list (owner only) ─────────────────────────────────────────────────
export const fetchStoryViewers = async (storyId, page = 1) => {
  const { data } = await api.get(`/stories/${storyId}/viewers?page=${page}`);
  return data;
};

// ─── React / unreact ─────────────────────────────────────────────────────────
export const reactToStory = async (storyId, emoji = "❤️") => {
  const { data } = await api.post(`/stories/${storyId}/react`, { emoji });
  return data;
};

export const unreactToStory = async (storyId) => {
  const { data } = await api.delete(`/stories/${storyId}/react`);
  return data;
};

// ─── Reply to story ───────────────────────────────────────────────────────────
export const replyToStory = async (storyId, text) => {
  const { data } = await api.post(`/stories/${storyId}/reply`, { text });
  return data;
};

// ─── Highlights ───────────────────────────────────────────────────────────────
export const fetchHighlights = async (userId = null) => {
  const url = userId ? `/stories/user/${userId}/highlights` : "/stories/highlights";
  const { data } = await api.get(url);
  return data.highlights || [];
};

export const fetchHighlightDetail = async (highlightId) => {
  const { data } = await api.get(`/stories/highlights/${highlightId}`);
  return data.highlight;
};

export const createHighlight = async ({ title, storyIds = [], coverUrl = "" }) => {
  const { data } = await api.post("/stories/highlights", { title, storyIds, coverUrl });
  return data.highlight;
};

export const updateHighlight = async (highlightId, updates) => {
  const { data } = await api.patch(`/stories/highlights/${highlightId}`, updates);
  return data.highlight;
};

export const addStoryToHighlight = async (highlightId, storyId) => {
  const { data } = await api.post(`/stories/highlights/${highlightId}/stories`, { storyId });
  return data.highlight;
};

export const removeStoryFromHighlight = async (highlightId, storyId) => {
  const { data } = await api.delete(`/stories/highlights/${highlightId}/stories/${storyId}`);
  return data.highlight;
};

export const deleteHighlight = async (highlightId) => {
  const { data } = await api.delete(`/stories/highlights/${highlightId}`);
  return data;
};

// ─── Close Friends ────────────────────────────────────────────────────────────
export const fetchCloseFriends = async () => {
  const { data } = await api.get("/stories/close-friends");
  return data.closeFriends || [];
};

export const toggleCloseFriend = async (userId) => {
  const { data } = await api.post(`/stories/close-friends/${userId}`);
  return data;
};

// ─── Private Story Archive ────────────────────────────────────────────────────
export const fetchStoryArchive = async (page = 1, limit = 24) => {
  const { data } = await api.get(`/stories/archive?page=${page}&limit=${limit}`);
  return data;
};

export const restoreArchivedStory = async (storyId) => {
  const { data } = await api.post(`/stories/archive/${storyId}/restore`);
  return data.story;
};

export const deleteArchivedStory = async (storyId) => {
  const { data } = await api.delete(`/stories/archive/${storyId}`);
  return data;
};

// ─── Interactive Stickers ─────────────────────────────────────────────────────
export const submitStickerResponse = async (storyId, stickerId, value) => {
  const { data } = await api.post(`/stories/${storyId}/stickers/${stickerId}/responses`, { value });
  return data.response;
};

export const fetchStickerResults = async (storyId, stickerId) => {
  const { data } = await api.get(`/stories/${storyId}/stickers/${stickerId}/results`);
  return data;
};
