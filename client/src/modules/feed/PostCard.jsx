import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bookmark,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Send,
  Trash2,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { createPostComment } from "../posts/post.api";
import { deleteUserPost, togglePostLike } from "./feed.api";
import EngagementBar from "../engagement/EngagementBar";
import RichText from "../../components/RichText";
import MediaTagOverlay from "../tagging/MediaTagOverlay";
import { fetchMediaTags } from "../tagging/tagging.api";
import VerifiedBadge from "../professional/VerifiedBadge";

export default function PostCard({ post, onDeleted }) {
  const { user } = useAuth();
  const author = post.authorId || {};
  const authorId = author._id || author;
  const isOwner = (user?._id || user?.id) === authorId;

  const [liked, setLiked] = useState(Boolean(post.isLiked));
  const [likeCount, setLikeCount] = useState(Number(post.likeCount || 0));
  const [liking, setLiking] = useState(false);
  const [saved, setSaved] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [commenting, setCommenting] = useState(false);
  const [mediaTags, setMediaTags] = useState([]);

  useEffect(() => {
    if (
      post?._id &&
      (post.hasMediaTags ||
        (Array.isArray(post.taggedUsers) && post.taggedUsers.length > 0))
    ) {
      fetchMediaTags("Post", post._id)
        .then(setMediaTags)
        .catch(() => {});
    }
  }, [post?._id, post?.hasMediaTags]);

  const handleComment = async (event) => {
    event.preventDefault();
    if (!commentText.trim() || commenting) return;
    setCommenting(true);
    try {
      await createPostComment(post._id, commentText.trim());
      setCommentText("");
    } finally {
      setCommenting(false);
    }
  };

  const handleLike = async () => {
    if (liking) return;
    const previousLiked = liked;
    const previousCount = likeCount;

    setLiked(!previousLiked);
    setLikeCount(previousLiked ? Math.max(0, previousCount - 1) : previousCount + 1);
    setLiking(true);
    try {
      const result = await togglePostLike(post._id, authorId);
      setLiked(result.liked);
      setLikeCount(result.totalLikes);
    } catch {
      setLiked(previousLiked);
      setLikeCount(previousCount);
    } finally {
      setLiking(false);
    }
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/post/${post._id}`;
    if (navigator.share) {
      await navigator.share({ title: "Staple post", url }).catch(() => {});
    } else {
      await navigator.clipboard?.writeText(url);
    }
  };

  const handleDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await deleteUserPost(post._id);
      onDeleted?.(post._id);
    } catch {
      setDeleting(false);
    }
  };

  const formattedDate = new Date(post.createdAt).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });

  const avatarUrl =
    author.avatar ||
    `https://api.dicebear.com/9.x/initials/svg?seed=${author.username || "Staple"}`;

  return (
    <article className="rounded-2xl bg-surface-container-lowest p-6 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex gap-2.5">
        <Link to={`/u/${author.username}`} className="shrink-0">
          <img
            src={avatarUrl}
            alt={author.username || "Author"}
            className="h-9 w-9 rounded-full object-cover"
          />
        </Link>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between">
            <div className="min-w-0">
              <p className="flex items-center gap-1 truncate text-[11px] font-medium">
                <span>{author.name || author.username}</span>
                <VerifiedBadge
                  isVerified={Boolean(author?.verification?.isVerified || author?.isVerified)}
                  badgeType={author?.verification?.badgeType || author?.badgeType || "creator"}
                  size="sm"
                />
              </p>
              <p className="mt-0.5 truncate font-mono text-[9px] text-[#93939f]">
                @{author.username} · {formattedDate}
              </p>
            </div>
            {isOwner ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                title="Delete post"
                className="rounded-md p-1 text-[#93939f] hover:bg-[#f5f3ee] hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            ) : (
              <button type="button" className="p-1 text-[#93939f]" aria-label="More options">
                <MoreHorizontal className="h-4 w-4" />
              </button>
            )}
          </div>

          {post.content && (
            <div className="mt-4 block">
              <p className="whitespace-pre-wrap text-[12px] leading-[19px] text-[#212121]">
                <RichText text={post.content} />
              </p>
            </div>
          )}

          {Array.isArray(post.media) && post.media.length > 0 && (
            <div
              className={`mt-3 grid gap-2 ${
                post.media.length > 1 ? "grid-cols-2" : "grid-cols-1"
              }`}
            >
              {post.media.map((item, index) => {
                const source = typeof item === "string" ? item : item.url;
                return (
                  <div key={source || index} className="relative">
                    {item?.type === "video" ? (
                      <video
                        src={source}
                        controls
                        className="max-h-64 w-full rounded-[16px] object-cover"
                      />
                    ) : (
                      <img
                        src={source}
                        alt="Post attachment"
                        loading="lazy"
                        className="max-h-64 w-full rounded-[16px] object-cover"
                      />
                    )}
                    <MediaTagOverlay tags={mediaTags} mediaIndex={index} />
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-3 border-t border-[#f0ece4] pt-2">
            <EngagementBar
              targetType="Post"
              targetId={post._id}
              authorId={authorId}
              initialLiked={liked}
              initialLikesCount={post.likesCount ?? post.likeCount ?? likeCount}
              initialCommentsCount={post.commentsCount ?? post.commentCount ?? 0}
              initialSharesCount={post.sharesCount ?? 0}
              initialHideLikesCount={Boolean(post.hideLikesCount)}
              initialCommentsDisabled={Boolean(post.commentsDisabled)}
              initialCommentFilterMode={post.commentFilterMode || "everyone"}
            />
          </div>
        </div>
      </div>
    </article>
  );
}