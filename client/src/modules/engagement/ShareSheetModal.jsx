import React, { useEffect, useState } from "react";
import { Repeat2, Send, Link2, Share2, X, Search, Check } from "lucide-react";
import { searchPeople } from "../messages/messages.api";
import { createShare } from "./engagement.api";

export default function ShareSheetModal({
  isOpen,
  onClose,
  targetType = "Post",
  targetId,
  onShared,
}) {
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [quoteMode, setQuoteMode] = useState(false);
  const [quoteText, setQuoteText] = useState("");
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setFeedback("");
    const t = setTimeout(() => {
      searchPeople(query.trim())
        .then((res) => setPeople(res || []))
        .catch(() => setPeople([]));
    }, 220);
    return () => clearTimeout(t);
  }, [isOpen, query]);

  if (!isOpen) return null;

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 10 ? [...prev, id] : prev
    );
  };

  const handleDmSend = async () => {
    if (!selectedIds.length || sending) return;
    setSending(true);
    try {
      const res = await createShare({
        targetType,
        targetId,
        shareChannel: "dm",
        quoteText,
        recipientIds: selectedIds,
      });
      onShared?.(res);
      setFeedback("Sent to direct messages!");
      setTimeout(onClose, 700);
    } catch (err) {
      setFeedback(err.response?.data?.message || "Failed to send");
    } finally {
      setSending(false);
    }
  };

  const handleRepost = async (isQuote = false) => {
    if (sending) return;
    setSending(true);
    try {
      const res = await createShare({
        targetType,
        targetId,
        shareChannel: isQuote ? "quote_repost" : "repost_feed",
        quoteText: isQuote ? quoteText : "",
      });
      onShared?.(res);
      setFeedback(isQuote ? "Quote repost published!" : "Reposted to your feed!");
      setTimeout(onClose, 700);
    } catch (err) {
      setFeedback(err.response?.data?.message || "Could not repost");
    } finally {
      setSending(false);
    }
  };

  const handleCopyLink = async () => {
    const url = `${window.location.origin}/post/${targetId}`;
    await navigator.clipboard?.writeText(url).catch(() => {});
    try {
      const res = await createShare({ targetType, targetId, shareChannel: "external_link" });
      onShared?.(res);
    } catch {}
    setFeedback("Link copied to clipboard!");
  };

  const handleNativeShare = async () => {
    const url = `${window.location.origin}/post/${targetId}`;
    if (navigator.share) {
      await navigator.share({ title: "Staple Post", url }).catch(() => {});
      createShare({ targetType, targetId, shareChannel: "native_share" }).catch(() => {});
    } else {
      await handleCopyLink();
    }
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
          <h3 className="text-[15px] font-bold text-[#18181b]">Share</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share sheet"
            className="rounded-full p-1 text-[#71717a] hover:bg-[#f4f2ea]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Quick-send search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#71717a]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search people to send via DM..."
            className="w-full rounded-2xl border border-[#ece8de] bg-[#faf9f5] pl-9 pr-3 py-2 text-xs outline-none"
          />
        </div>

        {/* Horizontal DM Recipients */}
        <div className="flex gap-3 overflow-x-auto no-scrollbar py-1">
          {people.slice(0, 12).map((p) => {
            const selected = selectedIds.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => toggleSelect(p.id)}
                className="flex flex-col items-center gap-1 shrink-0 w-16"
              >
                <div className={`relative rounded-full p-0.5 ${selected ? "ring-2 ring-black" : ""}`}>
                  <img
                    src={p.avatar || "/default-avatar.svg"}
                    alt={p.username}
                    className="h-11 w-11 rounded-full object-cover"
                  />
                  {selected && (
                    <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black text-white">
                      <Check className="h-2.5 w-2.5" />
                    </span>
                  )}
                </div>
                <span className="w-full truncate text-[10.5px] font-medium text-[#3f3f46]">
                  @{p.username}
                </span>
              </button>
            );
          })}
        </div>

        {(selectedIds.length > 0 || quoteMode) && (
          <input
            type="text"
            value={quoteText}
            onChange={(e) => setQuoteText(e.target.value)}
            placeholder={quoteMode ? "Add your thoughts to quote repost..." : "Optional message..."}
            maxLength={500}
            className="w-full rounded-2xl border border-[#ece8de] bg-[#faf9f5] px-3.5 py-2 text-xs outline-none"
          />
        )}

        {selectedIds.length > 0 && (
          <button
            type="button"
            disabled={sending}
            onClick={handleDmSend}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-black py-2.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Send to {selectedIds.length} recipient{selectedIds.length > 1 ? "s" : ""}</span>
          </button>
        )}

        {quoteMode && (
          <button
            type="button"
            disabled={sending}
            onClick={() => handleRepost(true)}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#1863dc] py-2.5 text-xs font-semibold text-white"
          >
            <Repeat2 className="h-3.5 w-3.5" />
            <span>Publish Quote Repost</span>
          </button>
        )}

        {/* Quick Action Row */}
        <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[#ece8de]">
          <button
            type="button"
            onClick={() => handleRepost(false)}
            className="flex flex-col items-center gap-1 rounded-2xl bg-[#f4f2ee] p-2.5 text-[11px] font-semibold hover:bg-[#eae6de]"
          >
            <Repeat2 className="h-4 w-4" />
            <span>Repost</span>
          </button>
          <button
            type="button"
            onClick={() => setQuoteMode((q) => !q)}
            className="flex flex-col items-center gap-1 rounded-2xl bg-[#f4f2ee] p-2.5 text-[11px] font-semibold hover:bg-[#eae6de]"
          >
            <Repeat2 className="h-4 w-4 text-[#1863dc]" />
            <span>Quote</span>
          </button>
          <button
            type="button"
            onClick={handleCopyLink}
            className="flex flex-col items-center gap-1 rounded-2xl bg-[#f4f2ee] p-2.5 text-[11px] font-semibold hover:bg-[#eae6de]"
          >
            <Link2 className="h-4 w-4" />
            <span>Copy Link</span>
          </button>
          <button
            type="button"
            onClick={handleNativeShare}
            className="flex flex-col items-center gap-1 rounded-2xl bg-[#f4f2ee] p-2.5 text-[11px] font-semibold hover:bg-[#eae6de]"
          >
            <Share2 className="h-4 w-4" />
            <span>More</span>
          </button>
        </div>

        {feedback && (
          <p className="text-center text-xs font-semibold text-emerald-600">{feedback}</p>
        )}
      </div>
    </div>
  );
}
