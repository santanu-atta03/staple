import api from "../../api/axios";

// Fetch Explore Feed (Supports category, view, search query, location, sorting, pagination)
export const fetchExploreFeedPage = async ({
  category = "for-you",
  view = "all",
  q = "",
  location = "",
  sort = "trending",
  page = 1,
  limit = 24,
} = {}) => {
  const queryParams = new URLSearchParams({
    category,
    view,
    q,
    location,
    sort,
    page: String(page),
    limit: String(limit),
  }).toString();

  const { data } = await api.get(`/explore?${queryParams}`);
  return {
    items: data.items || [],
    hasMore: Boolean(data.hasMore),
    page: data.page || page,
  };
};

export const fetchExploreTopics = async () => {
  const { data } = await api.get("/explore/topics");
  return data.topics || [];
};

export const fetchHashtagDetail = async (tag, { page = 1, limit = 20, sort = "trending" } = {}) => {
  const { data } = await api.get(`/explore/hashtags/${encodeURIComponent(tag)}`, {
    params: { page, limit, sort },
  });
  return data;
};

export const submitExploreFeedback = async ({ action, postId, creatorId, tag }) => {
  const { data } = await api.post("/explore/feedback", { action, postId, creatorId, tag });
  return data;
};

export const fetchExploreFeed = async (params = {}) => {
  const { items } = await fetchExploreFeedPage(params);
  return items;
};

// Fetch Explore Sidebar (Audio trends, popular creators, trending hashtags)
export const fetchExploreSidebar = async () => {
  const { data } = await api.get("/explore/sidebar");
  return {
    audioTrends: data.audioTrends || [],
    creators: data.creators || [],
    communities: data.communities || [],
    trendingHashtags: data.trendingHashtags || [],
  };
};

export const fetchSearchSuggestions = async (q = "", signal) => {
  const { data } = await api.get(`/search/suggestions?q=${encodeURIComponent(q)}`, { signal });
  return {
    people: data.people || [],
    hashtags: data.hashtags || [],
    history: data.history || [],
  };
};

export const fetchSearchHistory = async () => {
  const { data } = await api.get("/search/history");
  return data.history || [];
};

export const saveSearchHistory = async ({ query, type = "all", targetUsername = "" }) => {
  const { data } = await api.post("/search/history", { query, type, targetUsername });
  return data.entry;
};

export const deleteSearchHistoryItem = async (historyId) => {
  const { data } = await api.delete(`/search/history/${historyId}`);
  return data;
};

export const clearSearchHistory = async () => {
  const { data } = await api.delete("/search/history");
  return data;
};

export const fetchSuggestedAccounts = async ({ page = 1, limit = 15 } = {}) => {
  const { data } = await api.get(`/users/suggestions?page=${page}&limit=${limit}`);
  return {
    suggestions: data.suggestions || [],
    hasMore: Boolean(data.hasMore),
  };
};

// Fetch single explore item details
export const fetchSingleExplorePost = async (postId) => {
  const { data } = await api.get(`/explore/posts/${postId}`);
  return data.post;
};

// Toggle like on explore post
export const toggleExplorePostLike = async (postId) => {
  const { data } = await api.post(`/likes/${postId}`);
  return {
    ...data,
    isLiked: data.liked,
    likesCount: data.totalLikes,
  };
};

// Toggle bookmark on explore post
export const toggleExplorePostBookmark = async (postId) => {
  const { data } = await api.post(`/explore/posts/${postId}/bookmark`);
  return data;
};

// Add comment to explore post
export const addExplorePostComment = async (postId, text) => {
  const { data } = await api.post(`/explore/posts/${postId}/comments`, { text });
  return data;
};

// Follow / Unfollow creator
export const toggleFollowCreator = async (creatorId) => {
  const { data } = await api.post(`/explore/creators/${creatorId}/follow`);
  return data;
};

// Join / Leave community
export const toggleJoinCommunity = async (communityId) => {
  const { data } = await api.post(`/explore/communities/${communityId}/join`);
  return data;
};
