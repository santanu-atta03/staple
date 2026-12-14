import { useEffect, useState } from "react";
import { Check, X, Tag } from "lucide-react";
import { fetchPendingTags, updateTagApproval } from "./tagging.api";

export default function PendingTagsBanner({ onResolved }) {
  const [pending, setPending] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchPendingTags()
      .then((list) => {
        if (active) setPending(list || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleDecision = async (tagId, status) => {
    try {
      await updateTagApproval(tagId, status);
      setPending((prev) => prev.filter((t) => t._id !== tagId));
      onResolved?.(tagId, status);
    } catch {
      // ignore
    }
  };

  if (loading || pending.length === 0) return null;

  return (
    <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 dark:border-amber-900/40 dark:bg-amber-950/30">
      <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
        <Tag className="h-4 w-4" />
        <span>Pending Tag Requests ({pending.length})</span>
      </div>
      <div className="mt-2.5 space-y-2">
        {pending.map((item) => {
          const actor = item.taggedByUserId || {};
          return (
            <div
              key={item._id}
              className="flex items-center justify-between gap-3 rounded-xl bg-white px-3 py-2 shadow-2xs dark:bg-neutral-900"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={actor.avatar || "/default-avatar.svg"}
                  alt={actor.username || "user"}
                  className="h-8 w-8 rounded-full object-cover"
                />
                <p className="truncate text-xs text-neutral-700 dark:text-neutral-200">
                  <span className="font-semibold">@{actor.username}</span> tagged you in a post
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDecision(item._id, "approved")}
                  className="flex items-center gap-1 rounded-lg bg-neutral-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-black cursor-pointer"
                >
                  <Check className="h-3 w-3" />
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => handleDecision(item._id, "rejected")}
                  className="flex items-center gap-1 rounded-lg border border-neutral-200 px-2.5 py-1 text-[11px] font-semibold text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-300 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                  Decline
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
