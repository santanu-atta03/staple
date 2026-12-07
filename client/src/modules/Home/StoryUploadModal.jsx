import React, { useState, useRef, useCallback } from "react";
import {
  X, Image as ImageIcon, Video, Type, Sparkles, Loader2,
  Upload, Trash2, ChevronLeft, ChevronRight, Plus, MapPin,
  AtSign, Eye, EyeOff, Users, Lock, Globe,
} from "lucide-react";
import { createStory } from "../stories/story.api";
import { uploadMediaFiles } from "./home.api";
import ImageEditorModal from "../../components/ImageEditorModal";

const AUDIENCE_OPTIONS = [
  { value: "followers", label: "Followers", icon: <Users className="w-4 h-4" /> },
  { value: "close_friends", label: "Close Friends", icon: <Sparkles className="w-4 h-4 text-emerald-500" /> },
  { value: "public", label: "Public", icon: <Globe className="w-4 h-4" /> },
];

const REPLY_OPTIONS = [
  { value: "everyone", label: "Everyone" },
  { value: "followers", label: "Followers only" },
  { value: "none", label: "No one" },
];

const BG_COLORS = [
  "#1a1a1a", "#1863dc", "#ec4899", "#10b981", "#f59e0b",
  "#8b5cf6", "#ef4444", "#0ea5e9", "#f97316", "#6366f1",
];

const EMOJI_STICKERS = ["❤️", "🔥", "😂", "🎉", "✨", "👏", "💯", "🙌", "😍", "🎶"];

function SlidePreview({ slide, isActive, onClick, onRemove, index }) {
  const isVideo = slide.mediaType === "video";
  const isText = slide.mediaType === "text";

  return (
    <div
      className={`relative flex-shrink-0 w-14 h-20 rounded-lg overflow-hidden cursor-pointer border-2 transition-all ${
        isActive ? "border-[#1863dc] scale-105" : "border-transparent hover:border-[#c8c0b4]"
      }`}
      onClick={onClick}
    >
      {isText ? (
        <div className="w-full h-full flex items-center justify-center text-xs font-bold text-white p-1 text-center" style={{ backgroundColor: slide.bgColor }}>
          {slide.textContent?.slice(0, 20) || "Aa"}
        </div>
      ) : slide.previewUrl ? (
        isVideo ? (
          <video src={slide.previewUrl} className="w-full h-full object-cover" muted />
        ) : (
          <img src={slide.previewUrl} alt={`Slide ${index + 1}`} className="w-full h-full object-cover" />
        )
      ) : (
        <div className="w-full h-full bg-[#e8e2d9] flex items-center justify-center">
          <ImageIcon className="w-5 h-5 text-[#a8a09a]" />
        </div>
      )}
      {/* Slide number */}
      <span className="absolute top-0.5 left-0.5 bg-black/50 text-white text-[9px] px-1 rounded">{index + 1}</span>
      {/* Remove slide */}
      <button
        className="absolute top-0.5 right-0.5 bg-black/60 rounded-full p-0.5 text-white hover:bg-black/80"
        onClick={(e) => { e.stopPropagation(); onRemove(index); }}
      >
        <X className="w-2.5 h-2.5" />
      </button>
      <ImageEditorModal
        isOpen={editingImage && activeSlide?.mediaType === "image"}
        imageUrl={activeSlide?.previewUrl || ""}
        onClose={() => setEditingImage(false)}
        onSave={async (editedFile) => {
          updateSlide("file", editedFile);
          updateSlide("previewUrl", URL.createObjectURL(editedFile));
        }}
      />
    </div>
  );
}

export default function StoryUploadModal({ isOpen, onClose, onStoryCreated, currentUser }) {
  const [slides, setSlides] = useState([]);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [audience, setAudience] = useState("followers");
  const [allowReplies, setAllowReplies] = useState("everyone");
  const [showSettings, setShowSettings] = useState(false);
  const [editingImage, setEditingImage] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const fileInputRef = useRef(null);
  const textInputRef = useRef(null);

  if (!isOpen) return null;

  const activeSlide = slides[activeSlideIdx] || null;

  // ── Add media slide ───────────────────────────────────────────────────────
  const handleFileChange = (e) => {
    const files = Array.from(e.target.files || []);
    const newSlides = files.map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
      mediaType: file.type.startsWith("video/") ? "video" : "image",
      mediaUrl: "",
      caption: "",
      sticker: "",
      location: "",
      duration: file.type.startsWith("video/") ? 15 : 5,
      bgColor: "#1a1a1a",
      textColor: "#ffffff",
      textContent: "",
    }));
    setSlides((prev) => {
      const updated = [...prev, ...newSlides];
      setActiveSlideIdx(updated.length - 1);
      return updated;
    });
    // Reset input so same file can be re-added
    e.target.value = "";
  };

  // ── Add text slide ────────────────────────────────────────────────────────
  const addTextSlide = () => {
    const newSlide = {
      file: null,
      previewUrl: null,
      mediaType: "text",
      mediaUrl: "",
      caption: "",
      sticker: "",
      location: "",
      duration: 7,
      bgColor: BG_COLORS[Math.floor(Math.random() * BG_COLORS.length)],
      textColor: "#ffffff",
      textContent: "",
    };
    setSlides((prev) => {
      const updated = [...prev, newSlide];
      setActiveSlideIdx(updated.length - 1);
      return updated;
    });
  };

  // ── Update active slide field ─────────────────────────────────────────────
  const updateSlide = useCallback((field, value) => {
    setSlides((prev) =>
      prev.map((s, i) => (i === activeSlideIdx ? { ...s, [field]: value } : s))
    );
  }, [activeSlideIdx]);

  // ── Remove slide ──────────────────────────────────────────────────────────
  const removeSlide = (idx) => {
    setSlides((prev) => {
      const updated = prev.filter((_, i) => i !== idx);
      setActiveSlideIdx(Math.min(activeSlideIdx, Math.max(0, updated.length - 1)));
      return updated;
    });
  };

  // ── Publish ───────────────────────────────────────────────────────────────
  const handlePublish = async () => {
    if (slides.length === 0) return;
    setIsUploading(true);
    setUploadProgress(0);

    try {
      const resolvedSlides = [];
      for (let i = 0; i < slides.length; i++) {
        const slide = slides[i];
        setUploadProgress(Math.round((i / slides.length) * 80));

        let mediaUrl = slide.mediaUrl;
        if (slide.file && !mediaUrl) {
          const uploaded = await uploadMediaFiles([slide.file]);
          mediaUrl = uploaded?.[0]?.url || "";
        }

        resolvedSlides.push({
          mediaUrl: slide.mediaType === "text" ? "" : mediaUrl,
          mediaType: slide.mediaType,
          caption: slide.caption,
          sticker: slide.sticker,
          location: slide.location,
          duration: slide.duration,
          bgColor: slide.bgColor,
          textColor: slide.textColor,
          textContent: slide.textContent,
          mentions: [],
        });
      }

      setUploadProgress(90);
      const story = await createStory({ slides: resolvedSlides, audience, allowReplies });
      setUploadProgress(100);

      if (onStoryCreated) onStoryCreated(story);
      onClose();
    } catch (err) {
      console.error("Failed to publish story:", err);
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#f0ece6]">
          <h2 className="text-base font-bold text-[#18181b]">Create Story</h2>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-[#f0ece6] transition-colors">
            <X className="w-5 h-5 text-[#71717a]" />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-1 overflow-hidden">
          {/* Left: slide list + add buttons */}
          <div className="w-24 border-r border-[#f0ece6] flex flex-col items-center py-3 gap-2 overflow-y-auto bg-[#fbf9f5]">
            {slides.map((slide, i) => (
              <SlidePreview
                key={i}
                slide={slide}
                index={i}
                isActive={i === activeSlideIdx}
                onClick={() => setActiveSlideIdx(i)}
                onRemove={removeSlide}
              />
            ))}
            {/* Add media */}
            <button
              className="w-14 h-20 rounded-lg border-2 border-dashed border-[#c8c0b4] flex flex-col items-center justify-center gap-1 hover:border-[#1863dc] hover:bg-blue-50 transition-all"
              onClick={() => fileInputRef.current?.click()}
              title="Add photo or video"
            >
              <ImageIcon className="w-5 h-5 text-[#71717a]" />
              <span className="text-[9px] text-[#71717a]">Photo</span>
            </button>
            {/* Add text */}
            <button
              className="w-14 h-20 rounded-lg border-2 border-dashed border-[#c8c0b4] flex flex-col items-center justify-center gap-1 hover:border-[#1863dc] hover:bg-blue-50 transition-all"
              onClick={addTextSlide}
              title="Add text slide"
            >
              <Type className="w-5 h-5 text-[#71717a]" />
              <span className="text-[9px] text-[#71717a]">Text</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
              multiple
              className="hidden"
              onChange={handleFileChange}
            />
          </div>

          {/* Center: preview */}
          <div className="flex-1 flex flex-col">
            {!activeSlide ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8">
                <div className="w-16 h-16 rounded-2xl bg-[#f0ece6] flex items-center justify-center">
                  <Upload className="w-8 h-8 text-[#71717a]" />
                </div>
                <p className="text-sm font-semibold text-[#71717a] text-center">
                  Add a photo, video, or text slide to get started
                </p>
                <div className="flex gap-3">
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-2 px-4 py-2 bg-[#1863dc] text-white text-sm font-semibold rounded-xl hover:bg-[#1554c0] transition-colors"
                  >
                    <ImageIcon className="w-4 h-4" /> Add Photo / Video
                  </button>
                  <button
                    onClick={addTextSlide}
                    className="flex items-center gap-2 px-4 py-2 bg-[#f0ece6] text-[#18181b] text-sm font-semibold rounded-xl hover:bg-[#e8e2d9] transition-colors"
                  >
                    <Type className="w-4 h-4" /> Add Text
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto">
                {/* Media preview */}
                <div
                  className="relative w-full aspect-[9/16] max-h-64 overflow-hidden flex items-center justify-center"
                  style={{ backgroundColor: activeSlide.bgColor }}
                >
                  {activeSlide.mediaType === "text" ? (
                    <div className="text-center px-6">
                      <p className="text-2xl font-bold leading-tight" style={{ color: activeSlide.textColor }}>
                        {activeSlide.textContent || "Tap to add text…"}
                      </p>
                      {activeSlide.sticker && <span className="text-4xl mt-2 block">{activeSlide.sticker}</span>}
                    </div>
                  ) : activeSlide.mediaType === "video" ? (
                    <video
                      src={activeSlide.previewUrl}
                      className="w-full h-full object-contain"
                      controls
                      muted
                      loop
                    />
                  ) : (
                    <div className="relative w-full h-full flex items-center justify-center">
                      <img
                        src={activeSlide.previewUrl}
                        alt="Preview"
                        className="w-full h-full object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => setEditingImage(true)}
                        className="absolute bottom-3 right-3 rounded-full bg-black/75 px-3 py-1.5 text-xs font-semibold text-white hover:bg-black"
                      >
                        Crop / Edit
                      </button>
                    </div>
                  )}
                </div>

                {/* Slide editor */}
                <div className="p-4 space-y-3">
                  {/* Text-only: text input + bg color */}
                  {activeSlide.mediaType === "text" && (
                    <>
                      <textarea
                        value={activeSlide.textContent}
                        onChange={(e) => updateSlide("textContent", e.target.value)}
                        placeholder="What's on your mind?"
                        maxLength={300}
                        rows={3}
                        className="w-full border border-[#e8e2d9] rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1863dc] resize-none"
                      />
                      <div className="flex gap-2 flex-wrap">
                        {BG_COLORS.map((color) => (
                          <button
                            key={color}
                            className={`w-7 h-7 rounded-full border-2 transition-all ${activeSlide.bgColor === color ? "border-[#18181b] scale-110" : "border-transparent"}`}
                            style={{ backgroundColor: color }}
                            onClick={() => updateSlide("bgColor", color)}
                          />
                        ))}
                      </div>
                    </>
                  )}

                  {/* Caption */}
                  <input
                    type="text"
                    value={activeSlide.caption}
                    onChange={(e) => updateSlide("caption", e.target.value)}
                    placeholder="Add a caption…"
                    maxLength={500}
                    className="w-full border border-[#e8e2d9] rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1863dc]"
                  />

                  {/* Stickers */}
                  <div className="flex gap-2 flex-wrap">
                    {EMOJI_STICKERS.map((emoji) => (
                      <button
                        key={emoji}
                        onClick={() => updateSlide("sticker", activeSlide.sticker === emoji ? "" : emoji)}
                        className={`text-xl p-1 rounded-lg transition-all ${activeSlide.sticker === emoji ? "bg-[#e8f0fd] scale-110" : "hover:bg-[#f0ece6]"}`}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>

                  {/* Location */}
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#71717a] flex-shrink-0" />
                    <input
                      type="text"
                      value={activeSlide.location}
                      onChange={(e) => updateSlide("location", e.target.value)}
                      placeholder="Add location…"
                      maxLength={100}
                      className="flex-1 border border-[#e8e2d9] rounded-xl px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1863dc]"
                    />
                  </div>

                  {/* Quick Interactive Poll Sticker */}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={pollQuestion}
                      onChange={(e) => setPollQuestion(e.target.value)}
                      placeholder="Optional poll question (Yes / No)…"
                      maxLength={120}
                      className="flex-1 border border-[#e8e2d9] rounded-xl px-3 py-1.5 text-xs focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={!pollQuestion.trim()}
                      onClick={() => {
                        const existing = activeSlide.interactiveStickers || [];
                        updateSlide("interactiveStickers", [
                          ...existing,
                          {
                            stickerId: `poll_${Date.now()}`,
                            type: "poll",
                            question: pollQuestion.trim(),
                            options: ["Yes", "No"],
                          },
                        ]);
                        setPollQuestion("");
                      }}
                      className="rounded-xl bg-[#f0ece6] px-3 py-1.5 text-xs font-semibold hover:bg-[#e4ded4] disabled:opacity-40"
                    >
                      + Poll
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right: settings panel (collapsed by default) */}
          {showSettings && (
            <div className="w-56 border-l border-[#f0ece6] p-4 space-y-5 overflow-y-auto bg-[#fbf9f5]">
              <div>
                <p className="text-xs font-semibold text-[#71717a] mb-2 uppercase tracking-wide">Audience</p>
                <div className="space-y-1">
                  {AUDIENCE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => setAudience(opt.value)}
                      className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-all ${
                        audience === opt.value ? "bg-[#e8f0fd] text-[#1863dc]" : "hover:bg-[#f0ece6] text-[#18181b]"
                      }`}
                    >
                      {opt.icon} {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#71717a] mb-2 uppercase tracking-wide">Replies</p>
                <div className="space-y-1">
                  {REPLY_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => setAllowReplies(opt.value)}
                      className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-all ${
                        allowReplies === opt.value ? "bg-[#e8f0fd] text-[#1863dc]" : "hover:bg-[#f0ece6] text-[#18181b]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-[#f0ece6] px-5 py-3 flex items-center gap-3">
          <button
            onClick={() => setShowSettings((v) => !v)}
            className={`flex items-center gap-1.5 text-sm font-medium px-3 py-1.5 rounded-xl transition-all ${
              showSettings ? "bg-[#e8f0fd] text-[#1863dc]" : "text-[#71717a] hover:bg-[#f0ece6]"
            }`}
          >
            <Lock className="w-4 h-4" />
            {AUDIENCE_OPTIONS.find((o) => o.value === audience)?.label || "Followers"}
          </button>

          <div className="flex-1" />

          {isUploading && (
            <div className="flex items-center gap-2 text-sm text-[#71717a]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{uploadProgress}%</span>
              <div className="w-24 h-1.5 bg-[#f0ece6] rounded-full overflow-hidden">
                <div className="h-full bg-[#1863dc] transition-all" style={{ width: `${uploadProgress}%` }} />
              </div>
            </div>
          )}

          <button
            onClick={handlePublish}
            disabled={slides.length === 0 || isUploading}
            className="px-6 py-2 bg-[#1863dc] text-white text-sm font-bold rounded-xl hover:bg-[#1554c0] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isUploading ? "Publishing…" : `Publish${slides.length > 1 ? ` (${slides.length})` : ""}`}
          </button>
        </div>
      </div>
      <ImageEditorModal
        isOpen={editingImage && activeSlide?.mediaType === "image"}
        imageUrl={activeSlide?.previewUrl || ""}
        onClose={() => setEditingImage(false)}
        onSave={async (editedFile) => {
          updateSlide("file", editedFile);
          updateSlide("previewUrl", URL.createObjectURL(editedFile));
        }}
      />
    </div>
  );
}
