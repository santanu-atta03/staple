import { useState } from "react";
import { Link } from "react-router-dom";
import { UserCheck, X, Search } from "lucide-react";
import { autocompleteMentions } from "./tagging.api";

/**
 * Interactive Media Tag Overlay:
 * - viewer mode: toggleable user-tag badge + floating @username pills with quick preview card
 * - editor mode: click/tap anywhere on media to drop a pin & pick a user
 */
export default function MediaTagOverlay({
  tags = [],
  mediaIndex = 0,
  editable = false,
  onAddTag,
  onRemoveTag,
}) {
  const [showTags, setShowTags] = useState(editable);
  const [selectedTag, setSelectedTag] = useState(null);
  const [pendingPoint, setPendingPoint] = useState(null); // { x, y }
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);

  const visibleTags = tags.filter((t) => (t.mediaIndex ?? 0) === mediaIndex);

  const handleSurfaceClick = async (e) => {
    if (!editable) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Number((((e.clientX - rect.left) / rect.width) * 100).toFixed(2));
    const y = Number((((e.clientY - rect.top) / rect.height) * 100).toFixed(2));
    setPendingPoint({
      x: Math.max(5, Math.min(95, x)),
      y: Math.max(5, Math.min(95, y)),
    });
    setSearchQuery("");
    try {
      const users = await autocompleteMentions("", 6);
      setSearchResults(users);
    } catch {
      setSearchResults([]);
    }
  };

  const handleSearchChange = async (val) => {
    setSearchQuery(val);
    try {
      const users = await autocompleteMentions(val, 6);
      setSearchResults(users);
    } catch {
      setSearchResults([]);
    }
  };

  return (
    <>
      {editable && (
        <div
          onClick={handleSurfaceClick}
          className="absolute inset-0 z-10 cursor-crosshair"
          title="Click anywhere on image to tag a person"
        />
      )}

      {/* Viewer Toggle Button */}
      {!editable && visibleTags.length > 0 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setShowTags((v) => !v);
            setSelectedTag(null);
          }}
          aria-label="Toggle tagged people"
          className="absolute bottom-3 left-3 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur-sm hover:bg-black/85 transition cursor-pointer"
        >
          <UserCheck className="h-4 w-4" />
        </button>
      )}

      {/* Floating Tag Pins */}
      {(showTags || editable) &&
        visibleTags.map((tag) => {
          const user = tag.taggedUserId || tag.user || {};
          const username = user.username || tag.username || "user";
          const x = tag.position?.x ?? 50;
          const y = tag.position?.y ?? 50;
          const key = tag._id || `${user._id || username}-${mediaIndex}`;
          return (
            <div
              key={key}
              style={{ left: `${x}%`, top: `${y}%` }}
              className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-1 rounded-full bg-black/80 px-2.5 py-1 text-[11px] font-semibold text-white shadow-lg backdrop-blur-sm">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedTag((prev) => (prev?._id === tag._id ? null : tag))
                  }
                  className="hover:underline cursor-pointer"
                >
                  @{username}
                </button>
                {editable && onRemoveTag && (
                  <button
                    type="button"
                    onClick={() => onRemoveTag(tag)}
                    className="ml-0.5 text-neutral-300 hover:text-white cursor-pointer"
                    aria-label={`Remove @${username} tag`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

      {/* Quick User Preview Popover */}
      {!editable && selectedTag && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-12 left-3 z-30 w-64 rounded-2xl border border-[#ece8de] bg-white p-3 shadow-xl dark:border-neutral-800 dark:bg-neutral-900"
        >
          <div className="flex items-center justify-between gap-2">
            <Link
              to={`/u/${encodeURIComponent(selectedTag.taggedUserId?.username || "")}`}
              className="flex items-center gap-2.5 min-w-0"
            >
              <img
                src={selectedTag.taggedUserId?.avatar || "/default-avatar.svg"}
                alt={selectedTag.taggedUserId?.username}
                className="h-9 w-9 rounded-full object-cover"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-neutral-900 dark:text-neutral-100">
                  @{selectedTag.taggedUserId?.username}
                </p>
                {selectedTag.taggedUserId?.fullName && (
                  <p className="truncate text-[11px] text-neutral-500">
                    {selectedTag.taggedUserId.fullName}
                  </p>
                )}
              </div>
            </Link>
            <button
              type="button"
              onClick={() => setSelectedTag(null)}
              className="text-neutral-400 hover:text-neutral-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {selectedTag.taggedUserId?.bio && (
            <p className="mt-2 line-clamp-2 text-[11px] text-neutral-600 dark:text-neutral-400">
              {selectedTag.taggedUserId.bio}
            </p>
          )}
          <Link
            to={`/u/${encodeURIComponent(selectedTag.taggedUserId?.username || "")}`}
            className="mt-2.5 block w-full rounded-xl bg-neutral-900 py-1.5 text-center text-[11px] font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-black"
          >
            View Profile
          </Link>
        </div>
      )}

      {/* Editor Tag Picker Popover */}
      {editable && pendingPoint && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute left-1/2 top-1/2 z-30 w-64 -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[#ece8de] bg-white p-3 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
        >
          <div className="flex items-center justify-between pb-2">
            <span className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
              Tag someone
            </span>
            <button
              type="button"
              onClick={() => setPendingPoint(null)}
              className="text-neutral-400 hover:text-neutral-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-neutral-400" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search username..."
              className="w-full rounded-xl border border-[#ece8de] bg-[#faf9f5] py-1.5 pl-8 pr-2.5 text-xs focus:border-black focus:outline-none dark:border-neutral-700 dark:bg-neutral-800"
            />
          </div>
          <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
            {searchResults.map((u) => (
              <button
                key={u._id}
                type="button"
                onClick={() => {
                  onAddTag?.({
                    taggedUserId: u._id,
                    username: u.username,
                    avatar: u.avatar,
                    mediaIndex,
                    position: pendingPoint,
                  });
                  setPendingPoint(null);
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left hover:bg-[#f3f0e8] dark:hover:bg-neutral-800"
              >
                <img
                  src={u.avatar || "/default-avatar.svg"}
                  alt={u.username}
                  className="h-6 w-6 rounded-full object-cover"
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold">@{u.username}</p>
                  {u.fullName && (
                    <p className="truncate text-[10px] text-neutral-500">
                      {u.fullName}
                    </p>
                  )}
                </div>
              </button>
            ))}
            {searchResults.length === 0 && (
              <p className="py-2 text-center text-[11px] text-neutral-400">
                No matching users
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
