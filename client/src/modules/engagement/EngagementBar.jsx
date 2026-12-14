import React, { useEffect, useRef, useState } from "react";
import { Heart, MessageCircle, Share2, BarChart3 } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useSocket } from "../../context/SocketContext";
import { toggleReaction, REACTION_META } from "./engagement.api";
import ReactionsListModal from "./ReactionsListModal";
import ShareSheetModal from "./ShareSheetModal";
import CommentDrawer from "./CommentDrawer";
import InsightsModal from "./InsightsModal";

export default function EngagementBar({
  targetType = "Post",
  targetId,
  authorId,
  initialLiked = false,
  initialReactionType = null,
  initialLikesCount = 0,
  initialCommentsCount = 0,
  initialSharesCount = 0,
  initialHideLikesCount = false,
  initialCommentsDisabled = false,
  initialCommentFilterMode = "everyone",
}) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const currentUserId = String(user?._id || user?.id || "");
  const isOwner = currentUserId && String(authorId) === currentUserId;

  const [reactionType, setReactionType] = useState(
    initialReactionType || (initialLiked ? "like" : null)
  );
  const [likesCount, setLikesCount] = useState(Number(initialLikesCount || 0));
  const [commentsCount, setCommentsCount] = useState(Number(initialCommentsCount || 0));
  const [sharesCount, setSharesCount] = useState(Number(initialSharesCount || 0));
  const [settings, setSettings] = useState({
    hideLikesCount: Boolean(initialHideLikesCount),
    commentsDisabled: Boolean(initialCommentsDisabled),
    commentFilterMode: initialCommentFilterMode || "everyone",
  });

  const [showPicker, setShowPicker] = useState(false);
  const [showReactionsModal, setShowReactionsModal] = useState(false);
  const [showCommentsDrawer, setShowCommentsDrawer] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showInsightsModal, setShowInsightsModal] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!socket || !targetId) return;
    const onReaction = ({ targetId: tid, actorId, likesCount: lc }) => {
      if (tid === String(targetId) && actorId !== currentUserId && typeof lc === "number") {
        setLikesCount(lc);
      }
    };
    const onShare = ({ targetId: tid, actorId, sharesCount: sc }) => {
      if (tid === String(targetId) && actorId !== currentUserId && typeof sc === "number") {
        setSharesCount(sc);
      }
    };
    const onSettings = ({ targetId: tid, hideLikesCount, commentsDisabled, commentFilterMode }) => {
      if (tid === String(targetId)) {
        setSettings({ hideLikesCount, commentsDisabled, commentFilterMode });
      }
    };
    socket.on("engagement:reaction_updated", onReaction);
    socket.on("engagement:share_updated", onShare);
    socket.on("engagement:settings_updated", onSettings);
    return () => {
      socket.off("engagement:reaction_updated", onReaction);
      socket.off("engagement:share_updated", onShare);
      socket.off("engagement:settings_updated", onSettings);
    };
  }, [socket, targetId, currentUserId]);

  const handleReact = async (type = "like") => {
    if (busyRef.current) return;
    busyRef.current = true;
    setShowPicker(false);

    const prevType = reactionType;
    const prevCount = likesCount;
    const togglingOff = prevType === type;
    const nextType = togglingOff ? null : type;
    const nextCount = togglingOff
      ? Math.max(0, prevCount - 1)
      : prevType
      ? prevCount
      : prevCount + 1;

    setReactionType(nextType);
    setLikesCount(nextCount);

    try {
      const res = await toggleReaction({ targetType, targetId, reactionType: type });
      setReactionType(res.reactionType);
      setLikesCount(res.likesCount);
    } catch {
      setReactionType(prevType);
      setLikesCount(prevCount);
    } finally {
      busyRef.current = false;
    }
  };

  const activeMeta = REACTION_META.find((r) => r.type === reactionType);

  return (
    <div className="relative flex items-center justify-between pt-2">
      <div className="flex items-center gap-4">
        {/* Reaction Button + Floating Picker */}
        <div
          className="relative flex items-center gap-1.5"
          onMouseEnter={() => setShowPicker(true)}
          onMouseLeave={() => setShowPicker(false)}
        >
          {showPicker && (
            <div className="absolute bottom-full left-0 mb-1.5 z-30 flex items-center gap-1 rounded-full border border-[#ece8de] bg-white px-2 py-1 shadow-lg">
              {REACTION_META.map((r) => (
                <button
                  key={r.type}
                  type="button"
                  title={r.label}
                  onClick={() => handleReact(r.type)}
                  className="rounded-full p-1 text-base transition-transform hover:scale-125"
                >
                  {r.emoji}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => handleReact(reactionType || "like")}
            aria-label="React to post"
            className={`flex items-center gap-1 text-xs font-medium transition ${
              reactionType ? "text-rose-600 font-semibold" : "text-[#71717a] hover:text-black"
            }`}
          >
            {activeMeta ? (
              <span className="text-sm">{activeMeta.emoji}</span>
            ) : (
              <Heart className="h-4 w-4" />
            )}
          </button>
          {(!settings.hideLikesCount || isOwner) && (
            <button
              type="button"
              onClick={() => setShowReactionsModal(true)}
              className="text-xs font-medium text-[#71717a] hover:underline"
            >
              {likesCount}
            </button>
          )}
        </div>

        {/* Comment Button */}
        <button
          type="button"
          onClick={() => setShowCommentsDrawer(true)}
          aria-label="Open comments"
          className="flex items-center gap-1 text-xs font-medium text-[#71717a] hover:text-black"
        >
          <MessageCircle className="h-4 w-4" />
          <span>{commentsCount}</span>
        </button>

        {/* Share Button */}
        <button
          type="button"
          onClick={() => setShowShareModal(true)}
          aria-label="Share post"
          className="flex items-center gap-1 text-xs font-medium text-[#71717a] hover:text-black"
        >
          <Share2 className="h-4 w-4" />
          <span>{sharesCount}</span>
        </button>
      </div>

      {isOwner && (
        <button
          type="button"
          onClick={() => setShowInsightsModal(true)}
          aria-label="View insights and controls"
          title="Insights & Controls"
          className="rounded-full p-1 text-[#71717a] hover:bg-[#f4f2ee] hover:text-black"
        >
          <BarChart3 className="h-4 w-4" />
        </button>
      )}

      <ReactionsListModal
        isOpen={showReactionsModal}
        onClose={() => setShowReactionsModal(false)}
        targetType={targetType}
        targetId={targetId}
      />
      <ShareSheetModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        targetType={targetType}
        targetId={targetId}
        onShared={(res) => {
          if (typeof res?.sharesCount === "number") setSharesCount(res.sharesCount);
        }}
      />
      <CommentDrawer
        isOpen={showCommentsDrawer}
        onClose={() => setShowCommentsDrawer(false)}
        targetType={targetType}
        targetId={targetId}
        contentOwnerId={authorId}
        commentsDisabled={settings.commentsDisabled}
        onCountChange={(delta) => setCommentsCount((c) => Math.max(0, c + delta))}
      />
      <InsightsModal
        isOpen={showInsightsModal}
        onClose={() => setShowInsightsModal(false)}
        targetType={targetType}
        targetId={targetId}
        initialSettings={settings}
        onSettingsChanged={(s) => setSettings(s)}
      />
    </div>
  );
}
