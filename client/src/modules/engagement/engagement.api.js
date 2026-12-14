import api from "../../api/axios";

export const REACTION_META = [
  { type: "like", emoji: "❤️", label: "Like" },
  { type: "love", emoji: "😍", label: "Love" },
  { type: "haha", emoji: "😂", label: "Haha" },
  { type: "wow", emoji: "😮", label: "Wow" },
  { type: "sad", emoji: "😢", label: "Sad" },
  { type: "fire", emoji: "🔥", label: "Fire" },
  { type: "clap", emoji: "👏", label: "Clap" },
];

export const toggleReaction = async ({ targetType = "Post", targetId, reactionType = "like" }) => {
  const { data } = await api.post("/engagement/reactions/toggle", {
    targetType,
    targetId,
    reactionType,
  });
  return data;
};

export const fetchReactionsList = async ({
  targetType = "Post",
  targetId,
  reactionType = "",
  cursor = null,
  limit = 20,
}) => {
  const { data } = await api.get(`/engagement/reactions/${targetType}/${targetId}`, {
    params: { reactionType, cursor, limit },
  });
  return data;
};

export const createComment = async ({
  targetType = "Post",
  targetId,
  content,
  parentCommentId = null,
  replyToUserId = null,
  media = null,
}) => {
  const { data } = await api.post("/engagement/comments", {
    targetType,
    targetId,
    content,
    parentCommentId,
    replyToUserId,
    media,
  });
  return data.comment;
};

export const fetchComments = async ({
  targetType = "Post",
  targetId,
  sort = "top",
  cursor = null,
  limit = 20,
}) => {
  const { data } = await api.get(`/engagement/comments/${targetType}/${targetId}`, {
    params: { sort, cursor, limit },
  });
  return data;
};

export const fetchReplies = async ({ commentId, cursor = null, limit = 20 }) => {
  const { data } = await api.get(`/engagement/comments/${commentId}/replies`, {
    params: { cursor, limit },
  });
  return data;
};

export const editComment = async (commentId, content) => {
  const { data } = await api.patch(`/engagement/comments/${commentId}`, { content });
  return data.comment;
};

export const deleteComment = async (commentId) => {
  const { data } = await api.delete(`/engagement/comments/${commentId}`);
  return data;
};

export const pinComment = async (commentId) => {
  const { data } = await api.patch(`/engagement/comments/${commentId}/pin`);
  return data;
};

export const hideComment = async (commentId) => {
  const { data } = await api.patch(`/engagement/comments/${commentId}/hide`);
  return data;
};

export const createShare = async ({
  targetType = "Post",
  targetId,
  shareChannel,
  quoteText = "",
  recipientIds = [],
}) => {
  const { data } = await api.post("/engagement/shares", {
    targetType,
    targetId,
    shareChannel,
    quoteText,
    recipientIds,
  });
  return data;
};

export const undoRepost = async ({ targetType = "Post", targetId }) => {
  const { data } = await api.delete(`/engagement/shares/repost/${targetType}/${targetId}`);
  return data;
};

export const updateEngagementSettings = async ({
  targetType = "Post",
  targetId,
  hideLikesCount,
  commentsDisabled,
  commentFilterMode,
}) => {
  const { data } = await api.patch(`/engagement/settings/${targetType}/${targetId}`, {
    hideLikesCount,
    commentsDisabled,
    commentFilterMode,
  });
  return data.settings;
};

export const fetchEngagementInsights = async ({ targetType = "Post", targetId }) => {
  const { data } = await api.get(`/engagement/insights/${targetType}/${targetId}`);
  return data.insights;
};
