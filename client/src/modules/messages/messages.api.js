import api from "../../api/axios";

// Fetch list of conversations
export const fetchConversations = async (q = "", tab = "all") => {
  const { data } = await api.get(`/messages/conversations?q=${encodeURIComponent(q)}&tab=${tab}`);
  return data.conversations || [];
};

// Fetch notes
export const fetchNotes = async () => {
  const { data } = await api.get("/messages/notes");
  return data.notes || [];
};

export const searchPeople = async (query) => {
  const { data } = await api.get(`/messages/people?q=${encodeURIComponent(query)}`);
  return data.people || [];
};

// Update personal note
export const updateUserNote = async (note) => {
  const { data } = await api.post("/messages/notes", { note });
  return data.notes || [];
};

// Delete personal note
export const deleteUserNote = async () => {
  const { data } = await api.delete("/messages/notes");
  return data.notes || [];
};

// Reply to a user's note
export const replyToNote = async (id, text) => {
  const { data } = await api.post(`/messages/notes/${id}/reply`, { text });
  return data;
};

// Fetch single conversation with cursor-paginated messages
export const fetchConversation = async (id, { before = null, limit = 30 } = {}) => {
  const params = new URLSearchParams({ limit: String(limit) });
  if (before) params.set("before", before);
  const { data } = await api.get(`/messages/conversations/${id}?${params.toString()}`);
  return data.conversation;
};

// Send message (supports replyTo, forwarded, clientTempId, mediaMeta)
export const sendMessage = async (
  id,
  { text = "", type = "text", mediaUrl = null, mediaMeta = null, replyTo = null, forwarded = false, clientTempId = null }
) => {
  const { data } = await api.post(`/messages/conversations/${id}/messages`, {
    text,
    type,
    mediaUrl,
    mediaMeta,
    replyTo,
    forwarded,
    clientTempId,
  });
  return data;
};

export const markConversationRead = async (id) => {
  const { data } = await api.post(`/messages/conversations/${id}/read`);
  return data;
};

export const editMessage = async (chatId, messageId, text) => {
  const { data } = await api.patch(`/messages/conversations/${chatId}/messages/${messageId}`, { text });
  return data;
};

export const acceptMessageRequest = async (id) => {
  const { data } = await api.post(`/messages/conversations/${id}/accept`);
  return data;
};

export const togglePinConversation = async (id) => {
  const { data } = await api.post(`/messages/conversations/${id}/pin`);
  return data;
};

export const toggleArchiveConversation = async (id) => {
  const { data } = await api.post(`/messages/conversations/${id}/archive`);
  return data;
};

export const uploadMessageMedia = async (files, onProgress, signal) => {
  const formData = new FormData();
  for (let i = 0; i < files.length; i++) {
    formData.append("files", files[i]);
  }
  const { data } = await api.post("/uploads", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    signal,
    onUploadProgress: (evt) => {
      if (onProgress && evt.total) {
        onProgress(Math.round((evt.loaded * 100) / evt.total));
      }
    },
  });
  return data.media || [];
};

// React to message with emoji
export const reactToMessage = async (chatId, messageId, emoji) => {
  const { data } = await api.post(`/messages/conversations/${chatId}/messages/${messageId}/react`, {
    emoji,
  });
  return data;
};

// Forward message to multiple target chats
export const forwardMessage = async (sourceChatId, messageId, targetChatIds) => {
  const { data } = await api.post(`/messages/conversations/${sourceChatId}/messages/${messageId}/forward`, {
    targetChatIds,
  });
  return data;
};

// Unsend message
export const unsendMessage = async (chatId, messageId) => {
  const { data } = await api.delete(`/messages/conversations/${chatId}/messages/${messageId}`);
  return data;
};

// Toggle like on message
export const toggleLikeMessage = async (chatId, messageId) => {
  const { data } = await api.post(`/messages/conversations/${chatId}/messages/${messageId}/like`);
  return data;
};

// Delete conversation
export const deleteConversation = async (id) => {
  const { data } = await api.delete(`/messages/conversations/${id}`);
  return data;
};

// Toggle mute notifications
export const toggleMuteConversation = async (id) => {
  const { data } = await api.post(`/messages/conversations/${id}/mute`);
  return data;
};

// Toggle block user
export const toggleBlockConversation = async (id) => {
  const { data } = await api.post(`/messages/conversations/${id}/block`);
  return data;
};

export const createGroupConversation = async ({ groupName, participantIds, groupAvatar = "" }) => {
  const { data } = await api.post("/messages/conversations/group", {
    groupName,
    participantIds,
    groupAvatar,
  });
  return data.conversation;
};

export const addGroupMember = async (conversationId, userId) => {
  const { data } = await api.post(`/messages/conversations/${conversationId}/members`, { userId });
  return data.conversation;
};

export const removeGroupMember = async (conversationId, memberId) => {
  const { data } = await api.delete(`/messages/conversations/${conversationId}/members/${memberId}`);
  return data.conversation;
};

export const leaveGroup = async (conversationId) => {
  const { data } = await api.post(`/messages/conversations/${conversationId}/leave`);
  return data;
};

export const rejectMessageRequest = async (id) => {
  const { data } = await api.post(`/messages/conversations/${id}/reject`);
  return data;
};

export const deleteMessageForMe = async (chatId, messageId) => {
  const { data } = await api.delete(`/messages/conversations/${chatId}/messages/${messageId}?scope=me`);
  return data;
};

// Create new conversation
export const createConversation = async (userData) => {
  const { data } = await api.post("/messages/conversations", userData);
  return data.conversation;
};
