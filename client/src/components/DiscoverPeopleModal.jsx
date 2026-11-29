import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Loader2, Search, UserPlus, X } from "lucide-react";
import { searchPeople } from "../modules/Home/home.api";
import { fetchSuggestedAccounts } from "../modules/explore/explore.api";
import { toggleFollowUser } from "../modules/users/profile.api";

export default function DiscoverPeopleModal({ isOpen, onClose }) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [searchResults, setSearchResults] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setIsLoading(true);
    fetchSuggestedAccounts({ page: 1, limit: 20 })
      .then((res) => setSuggestions(res.suggestions || []))
      .catch(() => setSuggestions([]))
      .finally(() => setIsLoading(false));
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setIsLoading(true);
      try {
        const people = await searchPeople(trimmed);
        setSearchResults(people || []);
      } catch {
        setSearchResults([]);
      } finally {
        setIsLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, isOpen]);

  const handleToggleFollow = async (person) => {
    try {
      const res = await toggleFollowUser(person.username);
      const isFollowing = Boolean(res.isFollowing);
      const isRequested = Boolean(res.isRequested);
      const updater = (list) =>
        list.map((p) =>
          p.username === person.username
            ? {
                ...p,
                isFollowing,
                isRequested,
                followStatus: isFollowing ? "following" : isRequested ? "requested" : "follow",
              }
            : p
        );
      setSuggestions(updater);
      setSearchResults(updater);
    } catch {}
  };

  if (!isOpen) return null;

  const list = query.trim() ? searchResults : suggestions;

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
          <div className="flex items-center gap-2">
            <UserPlus className="h-4.5 w-4.5 text-[#1863dc]" />
            <h3 className="text-[15px] font-bold text-[#18181b]">Discover People</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close discover people"
            className="rounded-full p-1 text-[#71717a] hover:bg-[#f4f2ea] hover:text-black"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="border-b border-[#f0ede4] px-4 py-3">
          <div className="flex items-center gap-2 rounded-full border border-[#ece8de] bg-[#fbf9f5] px-3.5 py-2">
            <Search className="h-4 w-4 text-[#71717a]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search registered users by name or @username..."
              className="w-full bg-transparent text-[13px] text-[#18181b] placeholder-[#71717a] outline-none"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} className="text-[#71717a] hover:text-black">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="max-h-96 overflow-y-auto p-4 space-y-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#71717a]">
            {query.trim() ? "Search Results" : "Suggested Accounts"}
          </p>

          {isLoading ? (
            <div className="flex items-center justify-center py-8 text-[13px] text-[#71717a]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#1863dc]" />
              Loading people...
            </div>
          ) : list.length === 0 ? (
            <div className="py-8 text-center text-[13px] text-[#71717a]">
              {query.trim() ? `No users found for "${query}"` : "No suggestions available right now."}
            </div>
          ) : (
            list.map((person) => (
              <div key={person.id || person.username} className="flex items-center justify-between gap-3 rounded-xl p-2 hover:bg-[#faf9f5]">
                <Link
                  to={`/u/${encodeURIComponent(person.username)}`}
                  onClick={onClose}
                  className="flex items-center gap-3 min-w-0 flex-1"
                >
                  <img
                    src={person.avatar || "/default-avatar.svg"}
                    alt={person.name}
                    onError={(e) => {
                      e.target.src = "/default-avatar.svg";
                    }}
                    className="h-9 w-9 rounded-full object-cover ring-1 ring-black/5"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="truncate text-[13.5px] font-semibold text-[#18181b]">
                        {person.name}
                      </span>
                      {person.isVerified && (
                        <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#1863dc] text-white">
                          <Check className="h-2 w-2 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[12px] text-[#71717a]">
                      @{person.username}
                      {person.mutualCount > 0 ? ` · ${person.mutualCount} mutual` : ""}
                    </p>
                  </div>
                </Link>

                <button
                  type="button"
                  onClick={() => handleToggleFollow(person)}
                  className={`rounded-full px-3.5 py-1 text-[12px] font-semibold shrink-0 transition ${
                    person.isFollowing || person.isRequested
                      ? "bg-[#edeae3] text-[#18181b]"
                      : "bg-[#1863dc] text-white hover:bg-blue-600"
                  }`}
                >
                  {person.isFollowing ? "Following" : person.isRequested ? "Requested" : "Follow"}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
