import React, { useEffect, useState } from "react";
import { BarChart3, X, Loader2 } from "lucide-react";
import { fetchEngagementInsights, updateEngagementSettings, REACTION_META } from "./engagement.api";

export default function InsightsModal({
  isOpen,
  onClose,
  targetType = "Post",
  targetId,
  initialSettings = {},
  onSettingsChanged,
}) {
  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(false);
  const [settings, setSettings] = useState({
    hideLikesCount: Boolean(initialSettings.hideLikesCount),
    commentsDisabled: Boolean(initialSettings.commentsDisabled),
    commentFilterMode: initialSettings.commentFilterMode || "everyone",
  });

  useEffect(() => {
    if (!isOpen || !targetId) return;
    setLoading(true);
    fetchEngagementInsights({ targetType, targetId })
      .then((data) => setInsights(data))
      .catch(() => setInsights(null))
      .finally(() => setLoading(false));
  }, [isOpen, targetType, targetId]);

  if (!isOpen) return null;

  const saveSetting = async (patch) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    try {
      const saved = await updateEngagementSettings({ targetType, targetId, ...next });
      onSettingsChanged?.(saved);
    } catch {}
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#ece8de] pb-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4.5 w-4.5 text-[#1863dc]" />
            <h3 className="text-[15px] font-bold text-[#18181b]">Insights & Controls</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close insights"
            className="rounded-full p-1 text-[#71717a] hover:bg-[#f4f2ea]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-8 text-xs text-[#71717a] gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading insights...</span>
          </div>
        ) : insights ? (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-[#faf9f5] p-3 border border-[#ece8de]">
                <p className="text-[10.5px] text-[#71717a] uppercase">Likes</p>
                <p className="text-lg font-bold text-[#18181b]">{insights.likesCount}</p>
              </div>
              <div className="rounded-2xl bg-[#faf9f5] p-3 border border-[#ece8de]">
                <p className="text-[10.5px] text-[#71717a] uppercase">Comments</p>
                <p className="text-lg font-bold text-[#18181b]">{insights.commentsCount}</p>
              </div>
              <div className="rounded-2xl bg-[#faf9f5] p-3 border border-[#ece8de]">
                <p className="text-[10.5px] text-[#71717a] uppercase">Shares</p>
                <p className="text-lg font-bold text-[#18181b]">{insights.sharesCount}</p>
              </div>
            </div>

            <div className="rounded-2xl bg-[#faf9f5] p-3 border border-[#ece8de]">
              <p className="text-[11px] font-semibold text-[#71717a] mb-2">Reaction Breakdown</p>
              <div className="flex flex-wrap gap-2">
                {REACTION_META.map((r) => (
                  <span key={r.type} className="rounded-full bg-white px-2.5 py-1 text-xs border border-[#ece8de]">
                    {r.emoji} {insights.reactionCounts?.[r.type] || 0}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        <div className="space-y-3 border-t border-[#ece8de] pt-3 text-xs">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="font-medium text-[#18181b]">Hide like & reaction counts</span>
            <input
              type="checkbox"
              checked={settings.hideLikesCount}
              onChange={(e) => saveSetting({ hideLikesCount: e.target.checked })}
            />
          </label>
          <label className="flex items-center justify-between cursor-pointer">
            <span className="font-medium text-[#18181b]">Turn off commenting</span>
            <input
              type="checkbox"
              checked={settings.commentsDisabled}
              onChange={(e) => saveSetting({ commentsDisabled: e.target.checked })}
            />
          </label>
          <div>
            <label className="block font-medium text-[#18181b] mb-1">Who can comment</label>
            <select
              value={settings.commentFilterMode}
              onChange={(e) => saveSetting({ commentFilterMode: e.target.value })}
              className="w-full rounded-xl border border-[#ece8de] bg-[#faf9f5] px-3 py-2 text-xs outline-none"
            >
              <option value="everyone">Everyone</option>
              <option value="followers">Followers only</option>
              <option value="following">People you follow</option>
              <option value="none">Only you</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}
