import React, { useEffect, useState } from "react";
import { Image as ImageIcon, Film, Trash2, X, Loader2, CheckCircle2 } from "lucide-react";
import api from "../../api/axios";

export default function MediaLibraryModal({ isOpen, onClose, onSelectMedia }) {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState(null);

  const loadLibrary = async (activeFilter = filter) => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/uploads/library", { params: { filter: activeFilter } });
      setItems(data.items || []);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load media library");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadLibrary(filter);
    }
  }, [isOpen, filter]);

  const handleDelete = async (item) => {
    setError("");
    setDeletingId(item.publicId);
    try {
      await api.delete(`/uploads/library/${encodeURIComponent(item.publicId)}`);
      setItems((prev) => prev.filter((i) => i.url !== item.url));
    } catch (err) {
      setError(err.response?.data?.message || "Cannot delete referenced media");
    } finally {
      setDeletingId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-3xl bg-white p-6 shadow-2xl space-y-4 max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-[#ece8de] pb-3">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-5 w-5 text-[#18181b]" />
            <h3 className="text-[16px] font-bold text-[#18181b]">Your Media Library</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close media library"
            className="rounded-full p-1.5 text-neutral-500 hover:bg-neutral-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: "all", label: "All Media" },
            { id: "post", label: "Posts" },
            { id: "story", label: "Stories" },
            { id: "unused", label: "Unused" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                filter === tab.id ? "bg-black text-white" : "bg-[#f4f2ee] text-[#3f3f46]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <div className="flex-1 overflow-y-auto min-h-[240px]">
          {loading ? (
            <div className="flex items-center justify-center py-14 text-xs text-[#71717a] gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading your uploads...</span>
            </div>
          ) : items.length === 0 ? (
            <p className="py-12 text-center text-xs text-[#71717a]">No media found in this category.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {items.map((item) => (
                <div
                  key={item.url}
                  className="group relative overflow-hidden rounded-2xl border border-[#ece8de] bg-[#faf9f5]"
                >
                  <div className="aspect-square bg-neutral-900">
                    {item.type === "video" ? (
                      <div className="flex h-full w-full items-center justify-center text-white">
                        <Film className="h-7 w-7 opacity-80" />
                      </div>
                    ) : (
                      <img
                        src={item.url}
                        alt={item.publicId}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div className="p-2 flex items-center justify-between gap-1 bg-white">
                    <span className="truncate text-[10.5px] font-medium text-[#71717a]">
                      {item.sources.join(", ")} ({item.referenceCount})
                    </span>
                    <div className="flex items-center gap-1">
                      {onSelectMedia && (
                        <button
                          type="button"
                          title="Use in post"
                          onClick={() => {
                            onSelectMedia({ url: item.url, publicId: item.publicId, type: item.type });
                            onClose();
                          }}
                          className="rounded-full p-1 text-emerald-600 hover:bg-emerald-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {item.referenceCount === 0 && (
                        <button
                          type="button"
                          title="Delete unused media"
                          disabled={deletingId === item.publicId}
                          onClick={() => handleDelete(item)}
                          className="rounded-full p-1 text-red-600 hover:bg-red-50 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
