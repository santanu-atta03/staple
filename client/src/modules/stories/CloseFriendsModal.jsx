import React, { useState, useEffect } from "react";
import { X, Search, Star, UserCheck, UserPlus } from "lucide-react";
import { fetchCloseFriends, toggleCloseFriend } from "./story.api";

export default function CloseFriendsModal({ isOpen, onClose }) {
  const [friends, setFriends] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    fetchCloseFriends()
      .then((data) => {
        setFriends(data || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [isOpen]);

  const handleToggle = async (userId) => {
    try {
      const res = await toggleCloseFriend(userId);
      setFriends((prev) =>
        prev.map((f) =>
          f._id === userId ? { ...f, isCloseFriend: res.isCloseFriend } : f
        )
      );
    } catch (err) {
      console.error("Failed to toggle close friend:", err);
    }
  };

  if (!isOpen) return null;

  const filtered = friends.filter(
    (f) =>
      !search ||
      f.username?.toLowerCase().includes(search.toLowerCase()) ||
      f.name?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md rounded-2xl bg-[#fbf9f5] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-[#18181b]">
            <Star className="h-5 w-5 fill-[#1863dc] text-[#1863dc]" />
            Close Friends
          </h2>
          <button
            onClick={onClose}
            className="rounded-full p-1 hover:bg-[#ece8de] transition"
          >
            <X className="h-5 w-5 text-[#52525b]" />
          </button>
        </div>

        <p className="mb-4 text-sm text-[#52525b]">
          People on your Close Friends list can see your Close Friends stories.
        </p>

        {/* Search */}
        <div className="mb-4 flex items-center gap-2 rounded-full border border-[#ece8de] bg-white px-3 py-2">
          <Search className="h-4 w-4 text-[#a1a1aa]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search followers..."
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-[#a1a1aa]"
          />
        </div>

        {/* Friends List */}
        <div className="max-h-80 overflow-y-auto space-y-2">
          {loading && (
            <p className="py-4 text-center text-sm text-[#71717a]">Loading...</p>
          )}
          {!loading && filtered.length === 0 && (
            <p className="py-4 text-center text-sm text-[#71717a]">
              {search ? "No results found" : "No followers yet"}
            </p>
          )}
          {filtered.map((f) => (
            <div
              key={f._id}
              className="flex items-center gap-3 rounded-xl p-2 hover:bg-[#f5f3ef] transition"
            >
              <img
                src={f.avatar || f.profilePicture || "/default-avatar.svg"}
                alt={f.username}
                className="h-10 w-10 rounded-full object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[#18181b]">
                  {f.name || f.username}
                </p>
                <p className="truncate text-xs text-[#71717a]">@{f.username}</p>
              </div>
              <button
                onClick={() => handleToggle(f._id)}
                className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
                  f.isCloseFriend
                    ? "bg-[#1863dc] text-white"
                    : "border border-[#ece8de] text-[#52525b] hover:bg-[#ece8de]"
                }`}
              >
                {f.isCloseFriend ? (
                  <>
                    <UserCheck className="h-3 w-3" />
                    Added
                  </>
                ) : (
                  <>
                    <UserPlus className="h-3 w-3" />
                    Add
                  </>
                )}
              </button>
            </div>
          ))}
        </div>

        {/* Done */}
        <button
          onClick={onClose}
          className="mt-4 w-full rounded-full bg-[#1863dc] py-2.5 text-sm font-semibold text-white hover:bg-[#1554c0] transition active:scale-95"
        >
          Done
        </button>
      </div>
    </div>
  );
}
