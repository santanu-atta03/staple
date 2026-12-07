import React, { useState, useEffect, useRef, useCallback } from "react";
import { Link } from "react-router-dom";
import {
  X, ChevronLeft, ChevronRight, Trash2, Heart, Send,
  Pause, Play, Volume2, VolumeX, Eye, MoreHorizontal,
  Sparkles, Users, MessageCircle,
} from "lucide-react";
import { markStoryViewed, deleteStory, reactToStory, unreactToStory, replyToStory, fetchStoryViewers, submitStickerResponse, fetchStickerResults } from "../stories/story.api";

const SLIDE_DURATION = 5000; // ms per image slide
const EMOJI_QUICK = ["❤️", "😂", "🔥", "😮", "👏", "💯"];

// ─── Progress bar ─────────────────────────────────────────────────────────────
function StoryProgressBars({ total, current, progress }) {
  return (
    <div className="flex gap-1 w-full px-2 pt-2">
      {Array.from({ length: total }).map((_, i) => (
        <div key={i} className="flex-1 h-0.5 rounded-full bg-white/30 overflow-hidden">
          <div
            className="h-full bg-white transition-none"
            style={{
              width: i < current ? "100%" : i === current ? `${progress}%` : "0%",
              transition: i === current ? "width 0.1s linear" : "none",
            }}
          />
        </div>
      ))}
    </div>
  );
}

// ─── Viewer list panel ────────────────────────────────────────────────────────
function ViewerListPanel({ storyId, onClose }) {
  const [viewers, setViewers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetchStoryViewers(storyId)
      .then((d) => setViewers(d.viewers || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [storyId]);

  return (
    <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-2xl max-h-72 overflow-y-auto z-20 shadow-xl">
      <div className="sticky top-0 bg-white px-4 py-3 flex items-center justify-between border-b border-[#f0ece6]">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 text-[#71717a]" />
          <span className="text-sm font-semibold text-[#18181b]">{viewers.length} views</span>
        </div>
        <button onClick={onClose} className="p-1 rounded-full hover:bg-[#f0ece6]">
          <X className="w-4 h-4 text-[#71717a]" />
        </button>
      </div>
      {loading ? (
        <div className="p-6 text-center text-sm text-[#71717a]">Loading…</div>
      ) : viewers.length === 0 ? (
        <div className="p-6 text-center text-sm text-[#71717a]">No views yet</div>
      ) : (
        <div className="divide-y divide-[#f5f1eb]">
          {viewers.map((v) => (
            <div key={v._id} className="flex items-center gap-3 px-4 py-2.5">
              <img src={v.avatar} alt={v.username} className="w-8 h-8 rounded-full object-cover border border-[#e8e2d9]" onError={(e) => { e.target.src = "/default-avatar.svg"; }} />
              <div>
                <p className="text-sm font-semibold text-[#18181b]">@{v.username}</p>
                <p className="text-xs text-[#71717a]">{v.fullName}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Main viewer ─────────────────────────────────────────────────────────────
export default function StoryViewerModal({
  tray,            // array of { author, stories[], isOwnStory }
  initialTrayIdx = 0,
  onClose,
  currentUser,
  onDeleteStory,
}) {
  const [trayIdx, setTrayIdx] = useState(initialTrayIdx);
  const [slideIdx, setSlideIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [reaction, setReaction] = useState(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showViewers, setShowViewers] = useState(false);
  const [isSendingReply, setIsSendingReply] = useState(false);

  const videoRef = useRef(null);
  const intervalRef = useRef(null);
  const progressRef = useRef(0);

  const currentEntry = tray?.[trayIdx];
  const currentStories = currentEntry?.stories || [];
  const currentStory = currentStories[slideIdx];
  const activeSlide = currentStory?.slides?.[0] || currentStory;
  const isOwner = currentEntry?.isOwnStory;
  const totalSlides = currentStories.length;
  const isVideo = activeSlide?.mediaType === "video";

  // ── Auto-advance timer ────────────────────────────────────────────────────
  const advanceSlide = useCallback(() => {
    setSlideIdx((prev) => {
      if (prev + 1 < totalSlides) return prev + 1;
      // Move to next user in tray
      setTrayIdx((ti) => {
        if (ti + 1 < (tray?.length || 0)) { return ti + 1; }
        onClose?.();
        return ti;
      });
      return 0;
    });
    setProgress(0);
    progressRef.current = 0;
  }, [totalSlides, tray?.length, onClose]);

  // Start/reset timer whenever slide changes
  useEffect(() => {
    progressRef.current = 0;
    setProgress(0);
    clearInterval(intervalRef.current);

    if (isVideo) return; // Video drives its own duration via onEnded

    const duration = currentStory?.slides?.[0]?.duration
      ? currentStory.slides[0].duration * 1000
      : SLIDE_DURATION;

    intervalRef.current = setInterval(() => {
      if (isPaused) return;
      progressRef.current += 100;
      setProgress(Math.min((progressRef.current / duration) * 100, 100));
      if (progressRef.current >= duration) {
        clearInterval(intervalRef.current);
        advanceSlide();
      }
    }, 100);

    return () => clearInterval(intervalRef.current);
  }, [slideIdx, trayIdx, isPaused, isVideo, advanceSlide]);

  // Video sync
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (isPaused) vid.pause();
    else vid.play().catch(() => {});
    vid.muted = isMuted;
  }, [isPaused, isMuted, slideIdx, trayIdx]);

  // Pause when tab/window is backgrounded
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) setIsPaused(true);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "Escape") onClose?.();
      else if (e.key === "ArrowRight") goNext();
      else if (e.key === "ArrowLeft") goPrev();
      else if (e.key === " ") {
        e.preventDefault();
        setIsPaused((p) => !p);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  // Record view
  useEffect(() => {
    if (currentStory?._id || currentStory?.id) {
      markStoryViewed(currentStory._id || currentStory.id, slideIdx).catch(() => {});
    }
  }, [trayIdx, slideIdx]);

  // ── Navigation ─────────────────────────────────────────────────────────────
  const goNext = () => {
    setReaction(null);
    setShowEmojiPicker(false);
    setShowViewers(false);
    if (slideIdx + 1 < totalSlides) {
      setSlideIdx((p) => p + 1);
    } else if (trayIdx + 1 < (tray?.length || 0)) {
      setTrayIdx((p) => p + 1);
      setSlideIdx(0);
    } else {
      onClose?.();
    }
    setProgress(0);
    progressRef.current = 0;
  };

  const goPrev = () => {
    setReaction(null);
    setShowEmojiPicker(false);
    setShowViewers(false);
    if (slideIdx > 0) {
      setSlideIdx((p) => p - 1);
    } else if (trayIdx > 0) {
      setTrayIdx((p) => p - 1);
      setSlideIdx(0);
    }
    setProgress(0);
    progressRef.current = 0;
  };

  // ── Delete ─────────────────────────────────────────────────────────────────
  const handleDelete = async () => {
    const id = currentStory?._id || currentStory?.id;
    if (!id) return;
    try {
      await deleteStory(id);
      onDeleteStory?.(id);
      goNext();
    } catch {}
  };

  // ── Reaction ───────────────────────────────────────────────────────────────
  const handleReact = async (emoji) => {
    const id = currentStory?._id || currentStory?.id;
    if (!id) return;
    setShowEmojiPicker(false);
    if (reaction === emoji) {
      await unreactToStory(id).catch(() => {});
      setReaction(null);
    } else {
      await reactToStory(id, emoji).catch(() => {});
      setReaction(emoji);
    }
  };

  // ── Reply ──────────────────────────────────────────────────────────────────
  const handleSendReply = async () => {
    if (!replyText.trim()) return;
    const id = currentStory?._id || currentStory?.id;
    if (!id) return;
    setIsSendingReply(true);
    try {
      await replyToStory(id, replyText.trim());
      setReplyText("");
    } catch {}
    setIsSendingReply(false);
  };

  if (!currentEntry || !currentStory) return null;

  const mediaUrl = activeSlide?.mediaUrl || currentStory?.mediaUrl || "";
  const caption = activeSlide?.caption || currentStory?.caption || "";
  const sticker = activeSlide?.sticker || "";
  const bgColor = activeSlide?.bgColor || "#1a1a1a";
  const textColor = activeSlide?.textColor || "#ffffff";
  const isTextStory = activeSlide?.mediaType === "text";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90">
      {/* Click-away close */}
      <div className="absolute inset-0" onClick={onClose} />

      {/* Story card */}
      <div
        className="relative w-full max-w-sm h-full max-h-[90vh] rounded-2xl overflow-hidden flex flex-col select-none"
        style={{ backgroundColor: isTextStory ? bgColor : "#000" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Progress bars */}
        <StoryProgressBars total={totalSlides} current={slideIdx} progress={progress} />

        {/* Top bar */}
        <div className="flex items-center gap-3 px-3 py-2 z-10">
          <Link to={`/u/${currentEntry.author?.username}`} onClick={onClose}>
            <img
              src={currentEntry.author?.avatar || "/default-avatar.svg"}
              alt={currentEntry.author?.username}
              className="w-9 h-9 rounded-full border-2 border-white object-cover"
              onError={(e) => { e.target.src = "/default-avatar.svg"; }}
            />
          </Link>
          <div className="flex-1">
            <Link to={`/u/${currentEntry.author?.username}`} onClick={onClose} className="text-sm font-bold text-white hover:underline">
              @{currentEntry.author?.username}
            </Link>
            <p className="text-[11px] text-white/60">
              {currentStory?.createdAt ? new Date(currentStory.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}
            </p>
          </div>
          {/* Controls */}
          <div className="flex items-center gap-1.5">
            <button
              className="p-1.5 rounded-full text-white hover:bg-white/20"
              onClick={() => setIsPaused((v) => !v)}
            >
              {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
            {isVideo && (
              <button className="p-1.5 rounded-full text-white hover:bg-white/20" onClick={() => setIsMuted((v) => !v)}>
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            )}
            {isOwner && (
              <button className="p-1.5 rounded-full text-white hover:bg-white/20" onClick={() => setShowViewers((v) => !v)}>
                <Eye className="w-4 h-4" />
              </button>
            )}
            {isOwner && (
              <button className="p-1.5 rounded-full text-white hover:bg-red-500/80" onClick={handleDelete}>
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button className="p-1.5 rounded-full text-white hover:bg-white/20" onClick={onClose}>
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Media / Content */}
        <div
          className="flex-1 relative overflow-hidden flex items-center justify-center cursor-pointer"
          onPointerDown={() => setIsPaused(true)}
          onPointerUp={() => setIsPaused(false)}
        >
          {isTextStory ? (
            <div className="text-center px-8" style={{ color: textColor }}>
              <p className="text-2xl font-bold leading-snug">{activeSlide?.textContent || ""}</p>
              {sticker && <span className="text-5xl mt-3 block">{sticker}</span>}
            </div>
          ) : isVideo ? (
            <video
              ref={videoRef}
              src={mediaUrl}
              className="w-full h-full object-contain"
              playsInline
              muted={isMuted}
              onEnded={advanceSlide}
              onLoadedData={() => {
                if (!isPaused) videoRef.current?.play().catch(() => {});
              }}
            />
          ) : (
            <img
              src={mediaUrl}
              alt="story"
              className="w-full h-full object-contain"
              onError={(e) => { e.target.src = "/default-story.jpg"; }}
            />
          )}

          {/* Sticker overlay for media */}
          {!isTextStory && sticker && (
            <span className="absolute bottom-16 left-1/2 -translate-x-1/2 text-4xl pointer-events-none">{sticker}</span>
          )}

          {/* Interactive Stickers (Poll / Question / Quiz / Emoji Slider) */}
          {Array.isArray(activeSlide?.interactiveStickers) && activeSlide.interactiveStickers.length > 0 && (
            <div
              className="absolute inset-x-4 bottom-14 z-20 space-y-2"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {activeSlide.interactiveStickers.map((st) => (
                <div key={st.stickerId} className="rounded-2xl bg-black/75 p-3 text-white backdrop-blur-md border border-white/15">
                  <p className="text-xs font-bold mb-2">{st.question || "Interactive Sticker"}</p>
                  {(st.type === "poll" || st.type === "quiz") && (
                    <div className="grid grid-cols-2 gap-1.5">
                      {(st.options || []).map((opt, oIdx) => (
                        <button
                          key={oIdx}
                          type="button"
                          onClick={async () => {
                            try {
                              await submitStickerResponse(currentStory._id || currentStory.id, st.stickerId, oIdx);
                              await fetchStickerResults(currentStory._id || currentStory.id, st.stickerId);
                            } catch {}
                          }}
                          className="rounded-xl bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-semibold text-left transition"
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Caption overlay */}
          {caption && (
            <div className="absolute bottom-2 left-0 right-0 px-4">
              <p className="text-sm text-white font-medium text-center drop-shadow-md">{caption}</p>
            </div>
          )}

          {/* Tap nav zones */}
          <button className="absolute left-0 top-0 h-full w-1/3 opacity-0" onClick={(e) => { e.stopPropagation(); goPrev(); }} />
          <button className="absolute right-0 top-0 h-full w-1/3 opacity-0" onClick={(e) => { e.stopPropagation(); goNext(); }} />
        </div>

        {/* Prev / Next arrows */}
        {trayIdx > 0 || slideIdx > 0 ? (
          <button
            className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/40 hover:bg-black/60 text-white rounded-full p-1.5 z-10"
            onClick={goPrev}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        ) : null}
        <button
          className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/40 hover:bg-black/60 text-white rounded-full p-1.5 z-10"
          onClick={goNext}
        >
          <ChevronRight className="w-5 h-5" />
        </button>

        {/* Bottom: reply + reaction */}
        {!isOwner && (
          <div className="bg-black/50 backdrop-blur-sm px-3 py-2 flex items-center gap-2 z-10">
            <input
              type="text"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSendReply()}
              placeholder="Reply…"
              className="flex-1 bg-white/10 text-white placeholder-white/50 text-sm rounded-full px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-white/40"
            />
            {/* Quick emoji reactions */}
            <div className="relative">
              <button
                className="p-1.5 text-white hover:bg-white/20 rounded-full"
                onClick={() => setShowEmojiPicker((v) => !v)}
              >
                <Heart className={`w-5 h-5 ${reaction ? "fill-rose-500 text-rose-500" : ""}`} />
              </button>
              {showEmojiPicker && (
                <div className="absolute bottom-10 right-0 bg-white rounded-2xl shadow-xl p-2 flex gap-1 z-30">
                  {EMOJI_QUICK.map((e) => (
                    <button
                      key={e}
                      className={`text-xl p-1.5 rounded-xl hover:bg-[#f0ece6] transition-all ${reaction === e ? "bg-rose-50 scale-125" : ""}`}
                      onClick={() => handleReact(e)}
                    >
                      {e}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              onClick={handleSendReply}
              disabled={!replyText.trim() || isSendingReply}
              className="p-1.5 text-white hover:bg-white/20 rounded-full disabled:opacity-40"
            >
              <Send className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Viewer list panel (owner) */}
        {showViewers && currentStory?._id && (
          <ViewerListPanel
            storyId={currentStory._id || currentStory.id}
            onClose={() => setShowViewers(false)}
          />
        )}
      </div>

      {/* Tray navigation arrows (outside card) */}
      {trayIdx > 0 && (
        <button
          className="absolute left-4 top-1/2 -translate-y-1/2 bg-white/10 hover:bg-white/20 text-white rounded-full p-2 z-50"
          onClick={() => { setTrayIdx((p) => Math.max(0, p - 1)); setSlideIdx(0); setProgress(0); }}
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
      )}
      {trayIdx < (tray?.length || 0) - 1 && (
        <button
          className="absolute right-4 top-1/2 -translate-y-1/2 bg-white/10 hover:bg-white/20 text-white rounded-full p-2 z-50"
          onClick={() => { setTrayIdx((p) => Math.min(tray.length - 1, p + 1)); setSlideIdx(0); setProgress(0); }}
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      )}
    </div>
  );
}
