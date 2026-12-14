import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Hash, Flame, Clock, Film, Grid } from "lucide-react";
import {
  fetchHashtagOverview,
  fetchHashtagPosts,
  fetchHashtagReels,
  fetchTrendingHashtags,
} from "./tagging.api";

export default function HashtagPage() {
  const { tag } = useParams();
  const [overview, setOverview] = useState(null);
  const [items, setItems] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [sort, setSort] = useState("top");
  const [tab, setTab] = useState("posts"); // posts | reels
  const [trending, setTrending] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [ov, content, tr] = await Promise.all([
          fetchHashtagOverview(tag),
          tab === "reels"
            ? fetchHashtagReels(tag, { sort, limit: 24 })
            : fetchHashtagPosts(tag, { sort, limit: 24 }),
          fetchTrendingHashtags(10),
        ]);
        if (!active) return;
        setOverview(ov);
        setItems(content.items || []);
        setNextCursor(content.nextCursor || null);
        setTrending(tr || []);
      } catch {
        if (active) setItems([]);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [tag, sort, tab]);

  const handleLoadMore = async () => {
    if (!nextCursor) return;
    const res =
      tab === "reels"
        ? await fetchHashtagReels(tag, { sort, cursor: nextCursor, limit: 24 })
        : await fetchHashtagPosts(tag, { sort, cursor: nextCursor, limit: 24 });
    setItems((prev) => [...prev, ...(res.items || [])]);
    setNextCursor(res.nextCursor || null);
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#ece8de] bg-white p-6 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#f3f0e8] text-neutral-900 dark:bg-neutral-800 dark:text-white">
            <Hash className="h-8 w-8" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">
              #{overview?.displayTag || tag}
            </h1>
            <p className="mt-1 text-sm text-neutral-500">
              {overview?.postsCount || 0} posts · {overview?.reelsCount || 0} reels
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSort("top")}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
              sort === "top"
                ? "bg-neutral-900 text-white dark:bg-white dark:text-black"
                : "bg-[#f3f0e8] text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            Top
          </button>
          <button
            type="button"
            onClick={() => setSort("recent")}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
              sort === "recent"
                ? "bg-neutral-900 text-white dark:bg-white dark:text-black"
                : "bg-[#f3f0e8] text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            Recent
          </button>
        </div>
      </div>

      {/* Trending Strip */}
      {trending.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <span className="shrink-0 text-xs font-semibold text-neutral-500">
            Trending:
          </span>
          {trending.map((ht) => (
            <Link
              key={ht.tag}
              to={`/hashtag/${encodeURIComponent(ht.tag)}`}
              className="shrink-0 rounded-full border border-[#ece8de] bg-white px-3 py-1 text-xs font-medium text-neutral-800 hover:bg-[#f3f0e8] dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
            >
              #{ht.displayTag || ht.tag}
            </Link>
          ))}
        </div>
      )}

      {/* Posts vs Reels Tabs */}
      <div className="flex items-center gap-2 border-b border-[#ece8de] pb-2 dark:border-neutral-800">
        <button
          type="button"
          onClick={() => setTab("posts")}
          className={`flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold cursor-pointer ${
            tab === "posts"
              ? "bg-[#f0eee9] text-neutral-900 dark:bg-neutral-800 dark:text-white"
              : "text-neutral-500"
          }`}
        >
          <Grid className="h-4 w-4" />
          Posts
        </button>
        <button
          type="button"
          onClick={() => setTab("reels")}
          className={`flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold cursor-pointer ${
            tab === "reels"
              ? "bg-[#f0eee9] text-neutral-900 dark:bg-neutral-800 dark:text-white"
              : "text-neutral-500"
          }`}
        >
          <Film className="h-4 w-4" />
          Reels
        </button>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="aspect-square animate-pulse rounded-2xl bg-[#f0eee9] dark:bg-neutral-800"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl border border-[#ece8de] bg-white p-12 text-center dark:border-neutral-800 dark:bg-neutral-900">
          <p className="text-sm font-medium text-neutral-500">
            No {tab} found for #{tag} yet.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {items.map((post) => {
            const thumb = post.media?.[0]?.url;
            return (
              <Link
                key={post._id}
                to={`/post/${post._id}`}
                className="group relative aspect-square overflow-hidden rounded-2xl border border-[#ece8de] bg-[#faf9f5] dark:border-neutral-800 dark:bg-neutral-900"
              >
                {thumb ? (
                  <img
                    src={thumb}
                    alt={post.content?.slice(0, 60) || "Post"}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center p-4 text-center text-xs text-neutral-700 dark:text-neutral-300">
                    <p className="line-clamp-4">{post.content}</p>
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}

      {nextCursor && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={handleLoadMore}
            className="rounded-xl bg-[#f0eee9] px-5 py-2 text-xs font-semibold text-neutral-800 hover:bg-[#e5e2db] dark:bg-neutral-800 dark:text-neutral-200 cursor-pointer"
          >
            Load more
          </button>
        </div>
      )}
    </div>
  );
}
