import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  X, Send, Pin, EyeOff, Trash2, Edit2, Heart, Loader2, CornerDownRight,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useSocket } from "../../context/SocketContext";
import MentionHashtagInput from "../tagging/MentionHashtagInput";
import { searchPeople } from "../Home/home.api";
import {
  fetchComments,
  fetchReplies,
  createComment,
  editComment,
  deleteComment,
  pinComment,
  hideComment,
  toggleReaction,
} from "./engagement.api";

export default function CommentDrawer({
  isOpen,
  onClose,
  targetType = "Post",
  targetId,
  contentOwnerId,
  commentsDisabled = false,
  onCountChange,
}) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const currentUserId = String(user?._id || user?.id || "");
  const isContentOwner = currentUserId && String(contentOwnerId) === currentUserId;

  const [comments, setComments] = useState([]);
  const [sort, setSort] = useState("top");
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [replyingTo, setReplyingTo] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [mentionSuggestions, setMentionSuggestions] = useState([]);
  const [errorMsg, setErrorMsg] = useState("");

  const loadComments = async (activeSort = sort, nextCursor = null, append = false) => {
    if (!targetId) return;
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetchComments({ targetType, targetId, sort: activeSort, cursor: nextCursor });
      setComments((prev) => (append ? [...prev, ...(res.comments || [])] : res.comments || []));
      setHasMore(Boolean(res.hasMore));
      setCursor(res.nextCursor || null);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || "Failed to load comments");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && targetId) {
      loadComments(sort, null, false);
    }
  }, [isOpen, targetId, sort]);

  // Real-time Socket.IO room subscription
  useEffect(() => {
    if (!socket || !isOpen || !targetId) return;
    socket.emit("engagement:join", { targetType, targetId });

    const onAdded = ({ targetId: tid, actorId, comment }) => {
      if (tid !== String(targetId) || actorId === currentUserId || !comment) return;
      setComments((prev) => [comment, ...prev]);
    };
    const onDeleted = ({ targetId: tid, commentId }) => {
      if (tid !== String(targetId)) return;
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    };
    const onPinned = ({ targetId: tid, commentId, isPinned }) => {
      if (tid !== String(targetId)) return;
      setComments((prev) =>
        prev.map((c) => (c.id === commentId ? { ...c, isPinned } : c))
      );
    };

    socket.on("engagement:comment_added", onAdded);
    socket.on("engagement:comment_deleted", onDeleted);
    socket.on("engagement:comment_pinned", onPinned);
    return () => {
      socket.emit("engagement:leave", { targetType, targetId });
      socket.off("engagement:comment_added", onAdded);
      socket.off("engagement:comment_deleted", onDeleted);
      socket.off("engagement:comment_pinned", onPinned);
    };
  }, [socket, isOpen, targetType, targetId, currentUserId]);

  // @mention autocomplete
  useEffect(() => {
    const match = text.match(/@([a-zA-Z0-9_]{2,20})$/);
    if (!match) {
      setMentionSuggestions([]);
      return;
    }
    const t = setTimeout(() => {
      searchPeople(match[1])
        .then((res) => setMentionSuggestions((res || []).slice(0, 5)))
        .catch(() => setMentionSuggestions([]));
    }, 200);
    return () => clearTimeout(t);
  }, [text]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (!text.trim() || submitting) return;
    setSubmitting(true);
    setErrorMsg("");
    try {
      const created = await createComment({
        targetType,
        targetId,
        content: text.trim(),
        parentCommentId: replyingTo?.id || null,
        replyToUserId: replyingTo?.author?.id || null,
      });
      if (replyingTo) {
        setComments((prev) =>
          prev.map((c) =>
            c.id === replyingTo.id
              ? { ...c, repliesCount: (c.repliesCount || 0) + 1, replies: [...(c.replies || []), created] }
              : c
          )
        );
      } else {
        setComments((prev) => [created, ...prev]);
      }
      onCountChange?.(1);
      setText("");
      setReplyingTo(null);
      setMentionSuggestions([]);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || "Could not post comment");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoadReplies = async (commentId) => {
    try {
      const res = await fetchReplies({ commentId });
      setComments((prev) =>
        prev.map((c) => (c.id === commentId ? { ...c, replies: res.replies || [] } : c))
      );
    } catch {}
  };

  const handleLikeComment = async (commentId) => {
    try {
      const res = await toggleReaction({ targetType: "Comment", targetId: commentId, reactionType: "like" });
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId ? { ...c, hasLiked: res.liked, likesCount: res.likesCount } : c
        )
      );
    } catch {}
  };

  const handleDelete = async (commentId) => {
    try {
      const res = await deleteComment(commentId);
      if (res.softDeleted) {
        setComments((prev) =>
          prev.map((c) => (c.id === commentId ? { ...c, isDeleted: true, content: "[Comment deleted]" } : c))
        );
      } else {
        setComments((prev) => prev.filter((c) => c.id !== commentId));
        onCountChange?.(-1);
      }
    } catch {}
  };

  const handleSaveEdit = async (commentId) => {
    if (!editText.trim()) return;
    try {
      const updated = await editComment(commentId, editText.trim());
      setComments((prev) => prev.map((c) => (c.id === commentId ? { ...c, ...updated } : c)));
      setEditingId(null);
    } catch {}
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#ece8de] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <h3 className="text-[15px] font-bold text-[#18181b]">Comments</h3>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="Sort comments"
              className="rounded-full bg-[#f4f2ee] px-2.5 py-1 text-[11px] font-semibold outline-none"
            >
              <option value="top">Top</option>
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
            </select>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comments"
            className="rounded-full p-1 text-[#71717a] hover:bg-[#f4f2ea]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loading && comments.length === 0 ? (
            <div className="flex items-center justify-center py-10 text-xs text-[#71717a] gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading comments...</span>
            </div>
          ) : comments.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#71717a]">
              {commentsDisabled ? "Comments are turned off." : "No comments yet. Start the conversation."}
            </p>
          ) : (
            comments.map((c) => (
              <div key={c.id} className="space-y-2">
                <div className="flex items-start gap-2.5">
                  <img
                    src={c.author?.avatar || "/default-avatar.svg"}
                    alt={c.author?.username}
                    className="h-8 w-8 rounded-full object-cover shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Link to={`/u/${c.author?.username}`} className="text-xs font-bold text-[#18181b]">
                        @{c.author?.username}
                      </Link>
                      {String(c.author?.id) === String(contentOwnerId) && (
                        <span className="rounded-full bg-black px-1.5 py-0.5 text-[9px] font-semibold text-white">
                          Creator
                        </span>
                      )}
                      {c.isPinned && (
                        <span className="flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800">
                          <Pin className="h-2.5 w-2.5" /> Pinned
                        </span>
                      )}
                      {c.isEdited && <span className="text-[10px] text-[#71717a]">(edited)</span>}
                    </div>

                    {editingId === c.id ? (
                      <div className="mt-1 flex gap-1.5">
                        <input
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          className="flex-1 rounded-xl border border-[#ece8de] px-2.5 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(c.id)}
                          className="rounded-xl bg-black px-2.5 py-1 text-[11px] text-white"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <p className="mt-0.5 text-xs text-[#27272a] whitespace-pre-wrap">{c.content}</p>
                    )}

                    <div className="mt-1 flex items-center gap-3 text-[11px] text-[#71717a]">
                      <button
                        type="button"
                        onClick={() => handleLikeComment(c.id)}
                        className={`flex items-center gap-1 ${c.hasLiked ? "text-rose-600 font-semibold" : ""}`}
                      >
                        <Heart className={`h-3 w-3 ${c.hasLiked ? "fill-current" : ""}`} />
                        <span>{c.likesCount || 0}</span>
                      </button>
                      {!commentsDisabled && (
                        <button type="button" onClick={() => setReplyingTo(c)} className="hover:text-black">
                          Reply
                        </button>
                      )}
                      {c.author?.id === currentUserId && !c.isDeleted && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(c.id);
                            setEditText(c.content);
                          }}
                          className="hover:text-black"
                        >
                          <Edit2 className="h-3 w-3" />
                        </button>
                      )}
                      {(c.author?.id === currentUserId || isContentOwner) && !c.isDeleted && (
                        <button type="button" onClick={() => handleDelete(c.id)} className="hover:text-red-600">
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                      {isContentOwner && !c.isDeleted && (
                        <>
                          <button
                            type="button"
                            title="Pin comment"
                            onClick={async () => {
                              const r = await pinComment(c.id).catch(() => null);
                              if (r) setComments((prev) => prev.map((x) => (x.id === c.id ? { ...x, isPinned: r.isPinned } : x)));
                            }}
                          >
                            <Pin className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            title="Hide comment"
                            onClick={async () => {
                              await hideComment(c.id).catch(() => {});
                              setComments((prev) => prev.filter((x) => x.id !== c.id));
                            }}
                          >
                            <EyeOff className="h-3 w-3" />
                          </button>
                        </>
                      )}
                    </div>

                    {/* Replies */}
                    {c.replies?.length > 0 && (
                      <div className="mt-2 space-y-1.5 border-l-2 border-[#ece8de] pl-3">
                        {c.replies.map((r) => (
                          <div key={r.id} className="text-xs">
                            <span className="font-semibold">@{r.author?.username}</span>{" "}
                            <span className="text-[#3f3f46]">{r.content}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {c.repliesCount > (c.replies?.length || 0) && (
                      <button
                        type="button"
                        onClick={() => handleLoadReplies(c.id)}
                        className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-[#1863dc]"
                      >
                        <CornerDownRight className="h-3 w-3" />
                        <span>View {c.repliesCount - (c.replies?.length || 0)} more replies</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
          {hasMore && (
            <button
              type="button"
              onClick={() => loadComments(sort, cursor, true)}
              className="w-full rounded-xl bg-[#f4f2ee] py-2 text-xs font-semibold"
            >
              Load more comments
            </button>
          )}
        </div>

        {errorMsg && <p className="px-4 py-1 text-xs text-red-600">{errorMsg}</p>}

        {!commentsDisabled && (
          <form onSubmit={handleSubmit} className="relative border-t border-[#ece8de] p-3 space-y-2">
            {mentionSuggestions.length > 0 && (
              <div className="absolute bottom-full left-3 right-3 mb-1 rounded-2xl border border-[#ece8de] bg-white p-1.5 shadow-lg">
                {mentionSuggestions.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      setText((prev) => prev.replace(/@([a-zA-Z0-9_]{2,20})$/, `@${u.username} `));
                      setMentionSuggestions([]);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs hover:bg-[#f4f2ee]"
                  >
                    <span className="font-semibold">@{u.username}</span>
                    <span className="text-[#71717a]">{u.fullName}</span>
                  </button>
                ))}
              </div>
            )}
            {replyingTo && (
              <div className="flex items-center justify-between rounded-xl bg-[#f4f2ee] px-3 py-1 text-[11px]">
                <span>Replying to @{replyingTo.author?.username}</span>
                <button type="button" onClick={() => setReplyingTo(null)}>
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <MentionHashtagInput
                  rows={1}
                  value={text}
                  onChange={setText}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSubmit(e);
                    }
                  }}
                  placeholder="Write a comment... (@mention, #hashtag)"
                  maxLength={2200}
                  className="w-full resize-none rounded-2xl border border-[#ece8de] bg-[#faf9f5] px-3.5 py-2 text-xs outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!text.trim() || submitting}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black text-white disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
