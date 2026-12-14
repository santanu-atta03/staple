import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, X, Check } from "lucide-react";
import { fetchReactionsList, REACTION_META } from "./engagement.api";

export default function ReactionsListModal({ isOpen, onClose, targetType = "Post", targetId }) {
  const [users, setUsers] = useState([]);
  const [filterType, setFilterType] = useState("");
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = async (type = filterType, nextCursor = null, append = false) => {
    if (!targetId) return;
    setLoading(true);
    try {
      const res = await fetchReactionsList({
        targetType,
        targetId,
        reactionType: type,
        cursor: nextCursor,
      });
      setHidden(Boolean(res.hidden));
      setUsers((prev) => (append ? [...prev, ...(res.users || [])] : res.users || []));
      setHasMore(Boolean(res.hasMore));
      setCursor(res.nextCursor || null);
    } catch {
      if (!append) setUsers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && targetId) {
      load(filterType, null, false);
    }
  }, [isOpen, targetId, filterType]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#ece8de] px-5 py-3.5">
          <h3 className="text-[15px] font-bold text-[#18181b]">Reactions</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reactions"
            className="rounded-full p-1 text-[#71717a] hover:bg-[#f4f2ea]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[#f0ece4] px-4 py-2 no-scrollbar">
          <button
            type="button"
            onClick={() => setFilterType("")}
            className={`rounded-full px-3 py-1 text-xs font-semibold shrink-0 ${
              filterType === "" ? "bg-black text-white" : "bg-[#f4f2ee] text-[#3f3f46]"
            }`}
          >
            All
          </button>
          {REACTION_META.map((r) => (
            <button
              key={r.type}
              type="button"
              onClick={() => setFilterType(r.type)}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold shrink-0 ${
                filterType === r.type ? "bg-black text-white" : "bg-[#f4f2ee] text-[#3f3f46]"
              }`}
            >
              {r.emoji} {r.label}
            </button>
          ))}
        </div>

        <div className="max-h-80 overflow-y-auto p-4 space-y-2">
          {hidden ? (
            <p className="py-8 text-center text-xs text-[#71717a]">
              The creator has hidden reaction counts for this post.
            </p>
          ) : loading && users.length === 0 ? (
            <div className="flex items-center justify-center py-8 text-xs text-[#71717a] gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading reactions...</span>
            </div>
          ) : users.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#71717a]">No reactions yet.</p>
          ) : (
            <>
              {users.map((u) => {
                const emoji = REACTION_META.find((r) => r.type === u.reactionType)?.emoji || "❤️";
                return (
                  <Link
                    key={u.id}
                    to={`/u/${encodeURIComponent(u.username)}`}
                    onClick={onClose}
                    className="flex items-center justify-between rounded-xl p-2 hover:bg-[#faf9f5]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative">
                        <img
                          src={u.avatar || "/default-avatar.svg"}
                          alt={u.username}
                          onError={(e) => {
                            e.currentTarget.src = "/default-avatar.svg";
                          }}
                          className="h-9 w-9 rounded-full object-cover"
                        />
                        <span className="absolute -bottom-1 -right-1 text-xs">{emoji}</span>
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="truncate text-xs font-semibold text-[#18181b]">
                            {u.fullName}
                          </span>
                          {u.isVerified && (
                            <span className="inline-flex h-3 w-3 items-center justify-center rounded-full bg-[#1863dc] text-white">
                              <Check className="h-2 w-2 stroke-[3]" />
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[11px] text-[#71717a]">@{u.username}</p>
                      </div>
                    </div>
                    {u.isFollowing && (
                      <span className="rounded-full bg-[#f0eee9] px-2.5 py-0.5 text-[11px] font-semibold text-[#3f3f46]">
                        Following
                      </span>
                    )}
                  </Link>
                );
              })}
              {hasMore && (
                <button
                  type="button"
                  onClick={() => load(filterType, cursor, true)}
                  disabled={loading}
                  className="w-full rounded-xl bg-[#f4f2ee] py-2 text-xs font-semibold text-[#18181b] hover:bg-[#eae6de]"
                >
                  {loading ? "Loading..." : "Load more"}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
