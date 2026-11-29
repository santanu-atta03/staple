import React, { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Search,
  SlidersHorizontal,
  Sparkles,
  Image as ImageIcon,
  Smile,
  UserPlus,
  Film,
  Heart,
  MessageCircle,
  Send,
  Bookmark,
  MoreHorizontal,
  Check,
  MapPin,
  TrendingUp,
  Users,
  Camera,
  Footprints,
  Music2,
  ArrowRight,
  Play,
  Pause,
  Coffee,
  X,
  Trash2,
  Loader2,
  Plus,
  Inbox,
  PenTool,
  Edit3,
  Globe,
  Lock,
  Eye,
  FileText,
  CornerDownRight,
  Share2,
  UploadCloud,
  ChevronDown,
  RefreshCw,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useSocket } from "../../context/SocketContext";
import {
  fetchFeedPage,
  createNewPost,
  deletePost,
  editPost,
  togglePostLike,
  addPostComment,
  fetchPostCommentsPage,
  fetchCommentReplies,
  replyToComment,
  editComment,
  deleteComment,
  toggleCommentReaction,
  toggleHideComment,
  sharePost,
  voteOnPoll,
  toggleBookmark,
  toggleAudioPlayback,
  fetchStoriesList,
  markStoryViewed,
  deleteStory,
  fetchSidebarData,
  toggleFollowPerson,
  toggleGroupMembership,
  uploadMediaFiles,
  searchPeople,
} from "./home.api";
import { toggleFollowUser } from "../users/profile.api";
import RichText from "../../components/RichText";
import LikesModal from "../../components/LikesModal";
import DiscoverPeopleModal from "../../components/DiscoverPeopleModal";

import StoryViewerModal from "./StoryViewerModal";
import StoryUploadModal from "./StoryUploadModal";
import GroupDetailsModal from "./GroupDetailsModal";
import CreateGroupModal from "./CreateGroupModal";
import EditPostModal from "./EditPostModal";
import DeletePostModal from "./DeletePostModal";

export default function HomePage() {
  const { user } = useAuth();
  const { socket, hasNewPosts, setHasNewPosts } = useSocket();
  const navigate = useNavigate();
  const [feedTab, setFeedTab] = useState("for-you");
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoadingFeed, setIsLoadingFeed] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [feedError, setFeedError] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const loadMoreRef = useRef(null);
  const [likesModalPostId, setLikesModalPostId] = useState(null);
  const [showDiscoverPeople, setShowDiscoverPeople] = useState(false);
  const [commentSortByPost, setCommentSortByPost] = useState({});
  const [commentHasMoreByPost, setCommentHasMoreByPost] = useState({});
  const [commentPageByPost, setCommentPageByPost] = useState({});
  const [loadingCommentsPostId, setLoadingCommentsPostId] = useState(null);
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editingCommentText, setEditingCommentText] = useState("");

  // People search state
  const [matchingPeople, setMatchingPeople] = useState([]);
  const [isSearchingPeople, setIsSearchingPeople] = useState(false);

  // Dynamic posts fetched strictly from backend database
  const [posts, setPosts] = useState([]);

  // Stories fetched from backend
  const [stories, setStories] = useState([]);

  // Sidebar Suggestions fetched from backend
  const [people, setPeople] = useState([]);
  const [trending, setTrending] = useState([]);
  const [groups, setGroups] = useState([]);

  // Blue dot beside "Following" text when there is something new (disappears upon clicking)
  const [hasNewFollowing, setHasNewFollowing] = useState(() => {
    const saved = localStorage.getItem("staple_has_new_following");
    return saved === "true";
  });

  // Composer State
  const [isComposerExpanded, setIsComposerExpanded] = useState(false);
  const [composerText, setComposerText] = useState("");
  const [selectedFeeling, setSelectedFeeling] = useState("");
  const [showFeelingPicker, setShowFeelingPicker] = useState(false);
  const [composerMediaList, setComposerMediaList] = useState([]);
  const [composerLocation, setComposerLocation] = useState("");
  const [showLocationInput, setShowLocationInput] = useState(false);
  const [postVisibility, setPostVisibility] = useState("public");
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [savedDraft, setSavedDraft] = useState(null);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [isSubmittingPost, setIsSubmittingPost] = useState(false);

  // Interactive Animations & Modal States
  const [flyingHeartPostId, setFlyingHeartPostId] = useState(null);
  const [bouncingLikePostId, setBouncingLikePostId] = useState(null);
  const [deletingPost, setDeletingPost] = useState(null);

  // Story Modals
  const [viewerStoryIndex, setViewerStoryIndex] = useState(null); // tray index
  const [showStoryUploadModal, setShowStoryUploadModal] = useState(false);

  // Convert flat stories array → tray format for StoryViewerModal
  // tray = [{ author, stories[], isOwnStory, hasUnseen }]
  const storiesTray = React.useMemo(() => {
    const grouped = new Map();
    stories.forEach((s) => {
      const key = s.authorId || s.username || s.name;
      if (!grouped.has(key)) {
        grouped.set(key, {
          author: {
            _id: s.authorId,
            username: s.username || s.name,
            name: s.name || s.username,
            avatar: s.avatar || "/default-avatar.svg",
          },
          stories: [],
          isOwnStory: !!s.isYours,
          hasUnseen: false,
        });
      }
      const entry = grouped.get(key);
      entry.stories.push(s);
      if (!s.isViewed) entry.hasUnseen = true;
    });
    // Own story first, then unseen, then seen
    const tray = Array.from(grouped.values());
    tray.sort((a, b) => {
      if (a.isOwnStory) return -1;
      if (b.isOwnStory) return 1;
      if (a.hasUnseen && !b.hasUnseen) return -1;
      if (!a.hasUnseen && b.hasUnseen) return 1;
      return 0;
    });
    return tray;
  }, [stories]);

  // Group Modals
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);

  // Edit Post Modal
  const [editingPost, setEditingPost] = useState(null);

  // Active Comments Inputs & Expanded States
  const [commentInputs, setCommentInputs] = useState({});
  const [replyInputs, setReplyInputs] = useState({});
  const [activeReplyBox, setActiveReplyBox] = useState(null); // commentId
  const [expandedComments, setExpandedComments] = useState({});

  // Audio Playback
  const [activeAudioPostId, setActiveAudioPostId] = useState(null);

  // Search input focus / recent searches
  const [isSearchFocused, setIsSearchFocused] = useState(false);

  // Toast alert
  const [toastMessage, setToastMessage] = useState(null);

  const composerInputRef = useRef(null);
  const fileInputRef = useRef(null);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2800);
  };

  const mergeUniquePosts = (prev, next) => {
    const seen = new Set();
    const merged = [];
    for (const item of [...prev, ...next]) {
      const key = String(item?._id || item?.id || "");
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
    return merged;
  };

  // 1. Initial & Paginated Load: Fetch Feed, Stories, and Sidebar from Backend DB
  const loadFeedData = async (targetPage = 1, { append = false, refresh = false } = {}) => {
    if (append) {
      setIsLoadingMore(true);
    } else {
      setIsLoadingFeed(true);
      if (refresh) setIsRefreshing(true);
    }
    setFeedError("");

    try {
      const res = await fetchFeedPage(feedTab, searchQuery, { page: targetPage, limit: 12 });
      setPosts((prev) => (append ? mergeUniquePosts(prev, res.posts) : res.posts));
      setHasMore(Boolean(res.hasMore));
      setPage(res.page || targetPage);
      if (targetPage === 1) {
        setHasNewPosts?.(false);
      }
    } catch (err) {
      console.error("Feed load error:", err);
      setFeedError("Could not load feed. Please try again.");
      if (!append) setPosts([]);
    } finally {
      setIsLoadingFeed(false);
      setIsLoadingMore(false);
      setIsRefreshing(false);
    }
  };

  const loadSidebarData = async () => {
    try {
      const data = await fetchSidebarData();
      if (data) {
        if (data.people) setPeople(data.people);
        if (data.trending) setTrending(data.trending);
        if (data.groups) setGroups(data.groups);
      }
    } catch (err) {
      console.warn("Sidebar load error:", err);
    }
  };

  const loadStoriesData = async () => {
    try {
      const data = await fetchStoriesList();
      setStories(data || []);
    } catch (err) {
      console.warn("Stories load error:", err);
    }
  };

  useEffect(() => {
    loadFeedData(1);
  }, [feedTab]);

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || !hasMore || isLoadingFeed || isLoadingMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadFeedData(page + 1, { append: true });
        }
      },
      { rootMargin: "240px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, isLoadingFeed, isLoadingMore, page, feedTab, searchQuery]);

  useEffect(() => {
    if (!socket) return;

    const handlePostLiked = ({ postId, likesCount }) => {
      setPosts((prev) =>
        prev.map((p) => (p._id === postId ? { ...p, likesCount } : p))
      );
    };

    const handlePostCommented = ({ postId, comment, commentsCount }) => {
      if (!comment) return;
      setPosts((prev) =>
        prev.map((p) => {
          if (p._id !== postId) return p;
          const exists = (p.comments || []).some((c) => c._id === comment._id);
          return {
            ...p,
            commentsCount: typeof commentsCount === "number" ? commentsCount : p.commentsCount,
            comments: exists ? p.comments : [comment, ...(p.comments || [])],
          };
        })
      );
    };

    const handleCommentUpdated = ({ postId, comment }) => {
      if (!comment) return;
      setPosts((prev) =>
        prev.map((p) =>
          p._id === postId
            ? {
                ...p,
                comments: (p.comments || []).map((c) =>
                  c._id === comment._id ? { ...c, ...comment } : c
                ),
              }
            : p
        )
      );
    };

    const handleCommentDeleted = ({ postId, commentId, commentsCount }) => {
      setPosts((prev) =>
        prev.map((p) =>
          p._id === postId
            ? {
                ...p,
                commentsCount: typeof commentsCount === "number" ? commentsCount : p.commentsCount,
                comments: (p.comments || [])
                  .filter((c) => c._id !== commentId)
                  .map((c) => ({
                    ...c,
                    replies: (c.replies || []).filter((r) => r._id !== commentId),
                  })),
              }
            : p
        )
      );
    };

    const handleCommentReacted = ({ postId, commentId, likesCount, reactionCounts }) => {
      setPosts((prev) =>
        prev.map((p) =>
          p._id === postId
            ? {
                ...p,
                comments: (p.comments || []).map((c) =>
                  c._id === commentId ? { ...c, likesCount, reactionCounts } : c
                ),
              }
            : p
        )
      );
    };

    socket.on("post:liked", handlePostLiked);
    socket.on("post:commented", handlePostCommented);
    socket.on("comment:updated", handleCommentUpdated);
    socket.on("comment:deleted", handleCommentDeleted);
    socket.on("comment:reacted", handleCommentReacted);

    return () => {
      socket.off("post:liked", handlePostLiked);
      socket.off("post:commented", handlePostCommented);
      socket.off("comment:updated", handleCommentUpdated);
      socket.off("comment:deleted", handleCommentDeleted);
      socket.off("comment:reacted", handleCommentReacted);
    };
  }, [socket]);

  useEffect(() => {
    loadSidebarData();
    loadStoriesData();

    // Check for saved local draft
    const draft = localStorage.getItem("staple_post_draft");
    if (draft) {
      try {
        setSavedDraft(JSON.parse(draft));
      } catch (e) {}
    }

    // Listen for global posts created from AppLayout
    const handleGlobalPostCreated = (e) => {
      if (e.detail) {
        setPosts((prev) => mergeUniquePosts([e.detail], prev));
        loadSidebarData();
        setHasNewFollowing(true);
        localStorage.setItem("staple_has_new_following", "true");
        showToast("New post appeared in feed!");
      }
    };
    window.addEventListener("staple:post_created", handleGlobalPostCreated);
    return () => window.removeEventListener("staple:post_created", handleGlobalPostCreated);
  }, []);

  // 2. Debounced search effect (feed + people search)
  useEffect(() => {
    const handler = setTimeout(async () => {
      loadFeedData(1);
      if (searchQuery.trim().length > 0) {
        setIsSearchingPeople(true);
        try {
          const results = await searchPeople(searchQuery.trim());
          setMatchingPeople(results);
        } catch (err) {
          console.warn("Failed to search people:", err);
          setMatchingPeople([]);
        } finally {
          setIsSearchingPeople(false);
        }
      } else {
        setMatchingPeople([]);
      }
    }, 280);

    return () => clearTimeout(handler);
  }, [searchQuery]);

  const handleToggleFollow = async (person, e) => {
    e.stopPropagation();
    try {
      const res = await toggleFollowUser(person.username);
      const isNowFollowing = Boolean(res.isFollowing);
      setMatchingPeople((prev) =>
        prev.map((p) =>
          p.id === person.id
            ? {
                ...p,
                isFollowing: isNowFollowing,
              }
            : p
        )
      );
      showToast(
        isNowFollowing
          ? `Following @${person.username}`
          : `Unfollowed @${person.username}`
      );
    } catch (err) {
      console.error("Failed to toggle follow:", err);
      showToast("Could not update follow status");
    }
  };

  // Handler: Real File Upload (Cloudinary / Backend Storage)
  const handleMediaUpload = async (e) => {
    const files = e.target.files;
    if (!files || !files.length) return;

    setIsUploadingMedia(true);
    try {
      const uploaded = await uploadMediaFiles(files);
      if (uploaded && uploaded.length > 0) {
        setComposerMediaList((prev) => [...prev, ...uploaded]);
        showToast(`Uploaded ${uploaded.length} photo(s) via Cloudinary`);
      }
    } catch (err) {
      console.error("Media upload error:", err);
      showToast("Photo upload failed");
    } finally {
      setIsUploadingMedia(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemoveComposerMedia = (index) => {
    setComposerMediaList((prev) => prev.filter((_, i) => i !== index));
  };

  // Handler: Draft management
  const handleSaveDraft = () => {
    if (!composerText.trim() && composerMediaList.length === 0) return;
    const draft = {
      text: composerText,
      media: composerMediaList,
      feeling: selectedFeeling,
      location: composerLocation,
      savedAt: new Date().toLocaleTimeString(),
    };
    localStorage.setItem("staple_post_draft", JSON.stringify(draft));
    setSavedDraft(draft);
    showToast("Draft saved locally");
  };

  const handleRestoreDraft = () => {
    if (!savedDraft) return;
    setComposerText(savedDraft.text || "");
    setComposerMediaList(savedDraft.media || []);
    setSelectedFeeling(savedDraft.feeling || "");
    setComposerLocation(savedDraft.location || "");
    showToast("Draft loaded into composer");
  };

  const handleClearDraft = () => {
    localStorage.removeItem("staple_post_draft");
    setSavedDraft(null);
    showToast("Draft cleared");
  };

  // Handler: Create Post (100% Backend & DB)
  const handleCreatePost = async (e) => {
    e?.preventDefault();
    if (!composerText.trim() && composerMediaList.length === 0) return;

    setIsSubmittingPost(true);
    const postPayload = {
      content: composerText.trim() + (selectedFeeling ? ` — feeling ${selectedFeeling}` : ""),
      media: composerMediaList,
      location: composerLocation,
      visibility: postVisibility,
    };

    try {
      const newPost = await createNewPost(postPayload);
      if (newPost) {
        setPosts((prev) => [newPost, ...prev]);
        showToast("Post published to database!");
        // Clear draft if it matched
        handleClearDraft();
        loadSidebarData();
      }
    } catch (err) {
      console.error("Failed to create post:", err);
      showToast("Failed to publish post");
    } finally {
      setComposerText("");
      setSelectedFeeling("");
      setComposerMediaList([]);
      setIsPreviewMode(false);
      setIsSubmittingPost(false);
      setIsComposerExpanded(false);
    }
  };

  // Handler: Open Delete Post Modal
  const handleOpenDeleteModal = (post) => {
    setDeletingPost(post);
  };

  // Handler: Confirm Delete Post (Backend & DB)
  const handleConfirmDeletePost = async (postId) => {
    try {
      await deletePost(postId);
      setPosts((prev) => prev.filter((p) => p._id !== postId));
      setDeletingPost(null);
      showToast("Post deleted from database");
      loadSidebarData();
    } catch (err) {
      console.error("Failed to delete post:", err);
      showToast("Failed to delete post");
    }
  };

  // Handler: Instagram-style Double-Click Like with Flying Heart pulled to Like button
  const handlePostDoubleClick = async (postId, e) => {
    // Avoid double clicks on buttons/inputs/links
    if (e?.target?.closest("button, a, input, textarea, select")) return;

    // Trigger flying heart animation immediately (appears in center)
    setFlyingHeartPostId(postId);

    const targetPost = posts.find((p) => p._id === postId);
    if (targetPost && !targetPost.isLiked) {
      // Slower release: the like count and button bounce trigger exactly as the heart lands into the like button (~520ms)!
      setTimeout(async () => {
        setBouncingLikePostId(postId);
        setTimeout(() => setBouncingLikePostId(null), 450);

        setPosts((prev) =>
          prev.map((p) =>
            p._id === postId
              ? { ...p, isLiked: true, likesCount: (p.likesCount || 0) + 1 }
              : p
          )
        );

        try {
          const res = await togglePostLike(postId);
          if (res) {
            const nextLiked = res.liked ?? res.isLiked ?? true;
            setPosts((prev) =>
              prev.map((p) =>
                p._id === postId
                  ? { ...p, isLiked: nextLiked, likesCount: res.likesCount ?? res.totalLikes ?? p.likesCount }
                  : p
              )
            );
          }
        } catch (err) {
          console.warn("Double click like sync failed:", err);
          setPosts((prev) =>
            prev.map((p) =>
              p._id === postId
                ? { ...p, isLiked: false, likesCount: Math.max(0, (p.likesCount || 1) - 1) }
                : p
            )
          );
        }
      }, 520);
    }

    setTimeout(() => {
      setFlyingHeartPostId((curr) => (curr === postId ? null : curr));
    }, 900);
  };

  // Handler: Toggle Like (Backend & DB with rollback)
  const handleToggleLike = async (postId) => {
    const current = posts.find((p) => p._id === postId);
    const prevLiked = Boolean(current?.isLiked);
    const prevCount = current?.likesCount || 0;

    setPosts((prev) =>
      prev.map((p) => {
        if (p._id === postId) {
          const newLiked = !p.isLiked;
          const newLikes = Math.max(0, (p.likesCount || 0) + (newLiked ? 1 : -1));
          return { ...p, isLiked: newLiked, likesCount: newLikes };
        }
        return p;
      })
    );

    try {
      const res = await togglePostLike(postId);
      if (res) {
        const nextLiked = res.liked ?? res.isLiked ?? !prevLiked;
        setPosts((prev) =>
          prev.map((p) =>
            p._id === postId
              ? { ...p, isLiked: nextLiked, likesCount: res.likesCount ?? res.totalLikes ?? prevCount }
              : p
          )
        );
      }
    } catch (err) {
      console.warn("Backend like sync failed:", err);
      setPosts((prev) =>
        prev.map((p) =>
          p._id === postId ? { ...p, isLiked: prevLiked, likesCount: prevCount } : p
        )
      );
      showToast("Failed to update like");
    }
  };

  // Handler: Toggle Bookmark (Backend & DB with rollback)
  const handleToggleBookmark = async (postId) => {
    const current = posts.find((p) => p._id === postId);
    const prevSaved = Boolean(current?.isSaved);

    setPosts((prev) =>
      prev.map((p) => (p._id === postId ? { ...p, isSaved: !p.isSaved } : p))
    );

    try {
      const res = await toggleBookmark(postId);
      showToast(res.isSaved ? "Saved to Bookmarks" : "Removed from Bookmarks");
    } catch (err) {
      console.warn("Backend bookmark sync:", err);
      setPosts((prev) =>
        prev.map((p) => (p._id === postId ? { ...p, isSaved: prevSaved } : p))
      );
      showToast("Failed to update bookmark");
    }
  };

  // Handler: Load Paginated/Sorted Comments
  const handleLoadComments = async (postId, { page = 1, sort, append = false } = {}) => {
    const activeSort = sort || commentSortByPost[postId] || "newest";
    setLoadingCommentsPostId(postId);
    try {
      const res = await fetchPostCommentsPage(postId, { page, limit: 10, sort: activeSort });
      setPosts((prev) =>
        prev.map((p) => {
          if (p._id !== postId) return p;
          const merged = append ? [...(p.comments || []), ...res.comments] : res.comments;
          const seen = new Set();
          const unique = merged.filter((c) => {
            if (!c?._id || seen.has(c._id)) return false;
            seen.add(c._id);
            return true;
          });
          return { ...p, comments: unique };
        })
      );
      setCommentHasMoreByPost((prev) => ({ ...prev, [postId]: res.hasMore }));
      setCommentPageByPost((prev) => ({ ...prev, [postId]: res.page }));
      if (sort) setCommentSortByPost((prev) => ({ ...prev, [postId]: sort }));
    } catch (err) {
      showToast("Could not load comments");
    } finally {
      setLoadingCommentsPostId(null);
    }
  };

  // Handler: Add Comment (Backend & DB)
  const handleAddComment = async (postId, e) => {
    e?.preventDefault();
    const commentText = commentInputs[postId]?.trim();
    if (!commentText) return;

    setCommentInputs((prev) => ({ ...prev, [postId]: "" }));

    try {
      const res = await addPostComment(postId, commentText);
      if (res && res.comment) {
        setPosts((prev) =>
          prev.map((p) => {
            if (p._id !== postId) return p;
            const exists = (p.comments || []).some((c) => c._id === res.comment._id);
            return {
              ...p,
              commentsCount: typeof res.commentsCount === "number" ? res.commentsCount : (p.commentsCount || 0) + 1,
              comments: exists ? p.comments : [res.comment, ...(p.comments || [])],
            };
          })
        );
        showToast("Comment posted!");
      }
    } catch (err) {
      setCommentInputs((prev) => ({ ...prev, [postId]: commentText }));
      showToast(err?.response?.data?.message || "Failed to add comment");
    }
  };

  // Handler: Add Threaded Reply to Comment
  const handleAddReply = async (postId, commentId, e) => {
    e?.preventDefault();
    const replyText = replyInputs[commentId]?.trim();
    if (!replyText) return;

    setReplyInputs((prev) => ({ ...prev, [commentId]: "" }));
    setActiveReplyBox(null);

    try {
      const res = await replyToComment(postId, commentId, replyText);
      if (res && res.comment) {
        setPosts((prev) =>
          prev.map((p) => {
            if (p._id !== postId) return p;
            return {
              ...p,
              commentsCount: typeof res.commentsCount === "number" ? res.commentsCount : (p.commentsCount || 0) + 1,
              comments: (p.comments || []).map((c) =>
                c._id === commentId
                  ? {
                      ...c,
                      repliesCount: (c.repliesCount || 0) + 1,
                      replies: [...(c.replies || []), res.comment],
                    }
                  : c
              ),
            };
          })
        );
        showToast("Reply sent!");
      }
    } catch (err) {
      setReplyInputs((prev) => ({ ...prev, [commentId]: replyText }));
      showToast(err?.response?.data?.message || "Failed to add reply");
    }
  };

  // Handler: Edit Own Comment / Reply
  const handleSaveEditComment = async (postId, commentId) => {
    const trimmed = editingCommentText.trim();
    if (!trimmed) return;
    try {
      const res = await editComment(commentId, trimmed);
      if (res?.comment) {
        setPosts((prev) =>
          prev.map((p) =>
            p._id === postId
              ? {
                  ...p,
                  comments: (p.comments || []).map((c) =>
                    c._id === commentId
                      ? { ...c, ...res.comment, replies: c.replies }
                      : {
                          ...c,
                          replies: (c.replies || []).map((r) =>
                            r._id === commentId ? { ...r, ...res.comment } : r
                          ),
                        }
                  ),
                }
              : p
          )
        );
        setEditingCommentId(null);
        setEditingCommentText("");
        showToast("Comment updated");
      }
    } catch (err) {
      showToast(err?.response?.data?.message || "Failed to update comment");
    }
  };

  // Handler: Like / React to Comment
  const handleToggleCommentReaction = async (postId, commentId, type = "like") => {
    try {
      const res = await toggleCommentReaction(commentId, type);
      setPosts((prev) =>
        prev.map((p) =>
          p._id === postId
            ? {
                ...p,
                comments: (p.comments || []).map((c) =>
                  c._id === commentId
                    ? { ...c, isLiked: res.liked, myReaction: res.myReaction, likesCount: res.likesCount, reactionCounts: res.reactionCounts }
                    : {
                        ...c,
                        replies: (c.replies || []).map((r) =>
                          r._id === commentId
                            ? { ...r, isLiked: res.liked, myReaction: res.myReaction, likesCount: res.likesCount }
                            : r
                        ),
                      }
                ),
              }
            : p
        )
      );
    } catch (err) {
      showToast("Failed to react to comment");
    }
  };

  // Handler: Load all replies for a comment
  const handleLoadReplies = async (postId, commentId) => {
    try {
      const res = await fetchCommentReplies(postId, commentId, { page: 1, limit: 25 });
      setPosts((prev) =>
        prev.map((p) =>
          p._id === postId
            ? {
                ...p,
                comments: (p.comments || []).map((c) =>
                  c._id === commentId ? { ...c, replies: res.replies } : c
                ),
              }
            : p
        )
      );
    } catch (err) {
      showToast("Could not load replies");
    }
  };

  // Handler: Toggle Post Comments Disabled (Owner only)
  const handleToggleCommentsDisabled = async (post) => {
    try {
      const updated = await editPost(post._id, { commentsDisabled: !post.commentsDisabled });
      setPosts((prev) =>
        prev.map((p) =>
          p._id === post._id ? { ...p, commentsDisabled: Boolean(updated?.commentsDisabled ?? !post.commentsDisabled) } : p
        )
      );
      showToast(!post.commentsDisabled ? "Comments disabled for this post" : "Comments enabled");
    } catch (err) {
      showToast("Failed to update comment settings");
    }
  };

  // Handler: Delete Comment
  const handleDeleteComment = async (postId, commentId) => {
    try {
      const res = await deleteComment(postId, commentId);
      setPosts((prev) =>
        prev.map((p) => {
          if (p._id === postId) {
            const nextComments = (p.comments || [])
              .filter((c) => c._id !== commentId)
              .map((c) => ({
                ...c,
                replies: (c.replies || []).filter((r) => r._id !== commentId),
              }));
            return {
              ...p,
              commentsCount: typeof res?.commentsCount === "number" ? res.commentsCount : Math.max(0, (p.commentsCount || 1) - 1),
              comments: nextComments,
            };
          }
          return p;
        })
      );
      showToast("Comment deleted");
    } catch (err) {
      console.error("Failed to delete comment:", err);
    }
  };

  // Handler: Vote on Poll (Backend & DB)
  const handleVotePoll = async (postId, optionId) => {
    try {
      const updatedPoll = await voteOnPoll(postId, optionId);
      if (updatedPoll) {
        setPosts((prev) =>
          prev.map((p) =>
            p._id === postId ? { ...p, poll: updatedPoll } : p
          )
        );
      }
    } catch (err) {
      console.error("Failed to vote:", err);
    }
  };

  // Handler: Toggle Audio
  const handleToggleAudio = async (postId) => {
    const isPlaying = activeAudioPostId === postId;
    setActiveAudioPostId(isPlaying ? null : postId);

    try {
      await toggleAudioPlayback(postId);
    } catch (err) {
      console.warn("Backend audio sync:", err);
    }
  };

  // Handler: Follow Person (Backend & DB)
  const handleToggleSuggestedFollow = async (personId) => {
    try {
      const updatedPerson = await toggleFollowPerson(personId);
      if (updatedPerson) {
        setPeople((prev) =>
          prev.map((p) => (p.id === personId ? updatedPerson : p))
        );
        showToast(
          updatedPerson.isFollowing
            ? `Followed ${updatedPerson.name}`
            : `Unfollowed ${updatedPerson.name}`
        );
        if (feedTab === "following") {
          loadFeedData();
        }
      }
    } catch (err) {
      console.error("Failed to toggle follow:", err);
    }
  };

  // Handler: Dismiss Suggested Person
  const handleDismissPerson = (personId) => {
    setPeople((prev) => prev.filter((p) => p.id !== personId));
    showToast("Suggestion dismissed");
  };

  // Handler: Join Group (Backend & DB)
  const handleToggleGroup = async (groupId) => {
    try {
      const updatedGroup = await toggleGroupMembership(groupId);
      if (updatedGroup) {
        setGroups((prev) =>
          prev.map((g) => (g.id === groupId ? updatedGroup : g))
        );
        showToast(
          updatedGroup.joined
            ? `Joined ${updatedGroup.name}`
            : `Left ${updatedGroup.name}`
        );
      }
    } catch (err) {
      console.error("Failed to toggle group:", err);
    }
  };

  // Handler: Click Trending Tag
  const handleSelectTrending = (tag) => {
    const cleanTag = tag.replace("#", "");
    setSearchQuery(cleanTag);
    showToast(`Filtering by ${tag}`);
  };

  // Handler: Story actions
  const handleOpenStoryViewer = (trayIdx) => {
    setViewerStoryIndex(trayIdx);
    // Mark first unseen slide of this tray entry as viewed
    const entry = storiesTray[trayIdx];
    if (entry) {
      const firstStory = entry.stories.find((s) => !s.isViewed) || entry.stories[0];
      if (firstStory) {
        markStoryViewed(firstStory.id || firstStory._id).catch(() => {});
        setStories((prev) =>
          prev.map((s) =>
            (s.id || s._id) === (firstStory.id || firstStory._id) ? { ...s, isViewed: true } : s
          )
        );
      }
    }
  };

  const handleDeleteOwnStory = async (storyId) => {
    try {
      await deleteStory(storyId);
      setStories((prev) => prev.filter((s) => s.id !== storyId));
      setViewerStoryIndex(null);
      showToast("Story deleted");
    } catch (err) {
      console.error("Failed to delete story:", err);
    }
  };

  return (
    <div className="w-full lg:h-screen lg:overflow-hidden">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 rounded-full bg-black/90 px-4 py-2 text-[12.5px] font-semibold text-white shadow-xl backdrop-blur animate-fade-in-slide">
          {toastMessage}
        </div>
      )}

      {/* Broad 2-Column Grid with generous spacing */}
      <div className="flex justify-between gap-6 pt-3 pb-16 lg:gap-8 xl:gap-10 lg:pt-3 lg:pb-0 lg:h-screen lg:overflow-hidden">
        {/* CENTER FEED COLUMN: Broad and spacious - ONLY this scrolls */}
        <section className="w-full flex-1 max-w-[700px] xl:max-w-[730px] space-y-4 sm:space-y-5 lg:h-screen lg:overflow-y-auto no-scrollbar lg:pb-28">
          {/* TOP TABS & CONTROLS */}
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFeedTab("for-you")}
                className={`rounded-full px-4 py-1.5 text-[14px] font-semibold transition-all duration-150 ${
                  feedTab === "for-you"
                    ? "bg-white text-black shadow-xs ring-1 ring-black/5"
                    : "text-[#52525b] hover:text-black"
                }`}
              >
                For You
              </button>
              <button
                type="button"
                onClick={() => setFeedTab("recommended")}
                className={`rounded-full px-4 py-1.5 text-[14px] font-medium transition-all duration-150 ${
                  feedTab === "recommended"
                    ? "bg-white text-black shadow-xs ring-1 ring-black/5 font-semibold"
                    : "text-[#52525b] hover:text-black"
                }`}
              >
                Recommended
              </button>
              <button
                type="button"
                onClick={() => {
                  setFeedTab("following");
                  if (hasNewFollowing) {
                    setHasNewFollowing(false);
                    localStorage.setItem("staple_has_new_following", "false");
                  }
                }}
                className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-[14px] font-medium transition-all duration-150 ${
                  feedTab === "following"
                    ? "bg-white text-black shadow-xs ring-1 ring-black/5 font-semibold"
                    : "text-[#52525b] hover:text-black"
                }`}
              >
                <span>Following</span>
                {hasNewFollowing && (
                  <span className="h-2 w-2 rounded-full bg-[#1863dc] ring-2 ring-white/80 animate-pulse" />
                )}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Refresh feed"
                onClick={() => loadFeedData(1, { refresh: true })}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#71717a] hover:bg-[#edeae3] hover:text-black transition"
              >
                <RefreshCw className={`h-4 w-4 stroke-[1.8] ${isRefreshing ? "animate-spin" : ""}`} />
              </button>
              <button
                type="button"
                aria-label="Feed preferences"
                onClick={() => showToast("For You ranks by follow affinity, recency & engagement")}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#71717a] hover:bg-[#edeae3] hover:text-black transition"
              >
                <SlidersHorizontal className="h-4.5 w-4.5 stroke-[1.8]" />
              </button>
              <button
                type="button"
                aria-label="Curated mode"
                onClick={() => loadFeedData(1, { refresh: true })}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#71717a] hover:bg-[#edeae3] hover:text-black transition"
              >
                <Sparkles className="h-4.5 w-4.5 stroke-[1.8]" />
              </button>
            </div>
          </div>

          {hasNewPosts && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => loadFeedData(1, { refresh: true })}
                className="inline-flex items-center gap-2 rounded-full bg-[#1863dc] px-4 py-1.5 text-[12.5px] font-semibold text-white shadow-sm transition hover:bg-[#1557c4]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>New posts available · Tap to refresh</span>
              </button>
            </div>
          )}

          {/* STORIES ROW */}
          <div className="rounded-[22px] border border-[#ece8de]/60 bg-white p-4 sm:p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <div className="no-scrollbar flex items-center gap-4 sm:gap-5 overflow-x-auto px-1">
              {/* Current user's story slot */}
              <div className="flex shrink-0 flex-col items-center gap-1.5">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      const ownTrayIdx = storiesTray.findIndex((e) => e.isOwnStory);
                      if (ownTrayIdx !== -1) {
                        handleOpenStoryViewer(ownTrayIdx);
                      } else {
                        setShowStoryUploadModal(true);
                      }
                    }}
                    className="flex h-15 w-15 items-center justify-center rounded-full p-[1.5px] transition hover:scale-105"
                  >
                    <img
                      src={user?.avatar || "/default-avatar.svg"}
                      alt="Your story"
                      onError={(e) => {
                        e.currentTarget.src = "/default-avatar.svg";
                      }}
                      className="h-full w-full rounded-full object-cover ring-2 ring-[#dcd8ce]"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowStoryUploadModal(true)}
                    title="Add a new story"
                    className="absolute bottom-0 right-0 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-[#1863dc] text-[12px] font-bold text-white shadow-xs transition hover:scale-110 active:scale-95"
                  >
                    +
                  </button>
                </div>
                <span className="max-w-18 truncate text-[12px] font-medium text-[#27272a]">
                  Your story
                </span>
              </div>

              {/* Dynamic Stories List */}
              {storiesTray
                .filter((entry) => !entry.isOwnStory)
                .map((entry, trayIdx) => {
                  // actual index in full tray (own story is at 0 if present)
                  const actualTrayIdx = storiesTray.indexOf(entry);
                  return (
                  <button
                    key={entry.author?._id || entry.author?.username || trayIdx}
                    type="button"
                    onClick={() => handleOpenStoryViewer(actualTrayIdx)}
                    className="group flex shrink-0 cursor-pointer flex-col items-center gap-1.5"
                  >
                    <div
                      className={`relative flex h-15 w-15 items-center justify-center rounded-full p-[2.5px] transition duration-200 group-hover:scale-105 ${
                        !entry.hasUnseen
                          ? "ring-2 ring-[#e4e0d6] bg-transparent"
                          : "bg-gradient-to-br from-[#da5c40] via-[#b8462c] to-[#18181b] shadow-xs"
                      }`}
                    >
                      <div className="h-full w-full rounded-full bg-[#fbf9f4] p-[2px]">
                        <img
                          src={entry.author?.avatar || "/default-avatar.svg"}
                          alt={entry.author?.name}
                          className="h-full w-full rounded-full object-cover"
                        />
                      </div>
                      {entry.hasUnseen && (
                        <span className="absolute -bottom-0.5 right-0.5 h-3 w-3 rounded-full bg-[#da5c40] ring-2 ring-[#fbf9f4]" />
                      )}
                    </div>
                    <span className="max-w-18 truncate text-[12px] font-medium text-[#27272a]">
                      {entry.author?.name || entry.author?.username}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* POST COMPOSER */}
          <div className="rounded-[24px] border border-[#ece8de]/70 bg-white p-3.5 sm:p-4.5 shadow-[0_1px_3px_rgba(0,0,0,0.03)] transition-all duration-200">
            {!isComposerExpanded ? (
              /* Collapsed View: Profile Avatar + Input Box ONLY */
              <div
                data-post-composer-pill
                onClick={() => {
                  setIsComposerExpanded(true);
                  setTimeout(() => {
                    composerInputRef.current?.focus();
                  }, 80);
                }}
                className="flex items-center gap-3 cursor-pointer group select-none"
              >
                <img
                  src={
                    user?.avatar ||
                    `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(user?.username || "user")}`
                  }
                  alt={user?.name || user?.username || "Curator"}
                  onError={(e) => {
                    e.target.src = `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(user?.username || "user")}`;
                  }}
                  className="h-10 w-10 rounded-full object-cover ring-1 ring-black/5 shrink-0 transition-transform group-hover:scale-105"
                />

                <div className="flex flex-1 items-center justify-between rounded-full bg-[#f2efe9] px-4 sm:px-5 py-2.5 transition-colors group-hover:bg-[#edeae3]">
                  <span className="text-[13.5px] text-[#71717a] font-normal select-none">
                    What's on your mind{user?.name ? `, ${user.name.split(" ")[0]}` : ""}?
                  </span>
                  <Sparkles className="h-4 w-4 shrink-0 text-[#a1a1aa] transition-transform group-hover:rotate-12 group-hover:text-amber-500" />
                </div>
              </div>
            ) : (
              /* Expanded View: Exact Match to Attached Screenshot */
              <div className="animate-fade-in">
                {/* Draft Banner if exists */}
                {savedDraft && (
                  <div className="mb-3 flex items-center justify-between rounded-xl bg-[#faf7f0] border border-[#f0ece0] px-3 py-1.5 text-[12px]">
                    <div className="flex items-center gap-1.5 text-neutral-700">
                      <FileText className="h-3.5 w-3.5 text-neutral-500" />
                      <span>Unsaved draft from {savedDraft.savedAt}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRestoreDraft}
                        className="font-semibold text-[#1863dc] hover:underline"
                      >
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={handleClearDraft}
                        className="text-neutral-400 hover:text-rose-600"
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                )}

                <form onSubmit={handleCreatePost}>
                  {/* Top Bar: Profile Avatar, Public Dropdown, Location Pill, and Preview on far right */}
                  <div className="flex items-center justify-between gap-2 select-none">
                    <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
                      <img
                        src={
                          user?.avatar ||
                          `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(user?.username || "user")}`
                        }
                        alt={user?.name || user?.username || "Curator"}
                        onError={(e) => {
                          e.target.src = `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(user?.username || "user")}`;
                        }}
                        className="h-9 w-9 rounded-full object-cover ring-1 ring-black/5 shrink-0"
                      />

                      {/* Public Dropdown Pill */}
                      <div className="relative flex items-center gap-1.5 rounded-full bg-[#f2efe9] px-3.5 py-1.5 text-[12.5px] font-medium text-[#27272a] hover:bg-[#edeae3] transition cursor-pointer">
                        <Globe className="h-3.5 w-3.5 text-neutral-600 shrink-0" />
                        <select
                          value={postVisibility}
                          onChange={(e) => setPostVisibility(e.target.value)}
                          className="bg-transparent text-[12.5px] font-medium text-[#27272a] outline-none cursor-pointer appearance-none pr-3.5"
                        >
                          <option value="public">Public</option>
                          <option value="close_friends">Close Friends</option>
                          <option value="private">Only Me</option>
                        </select>
                        <ChevronDown className="h-3 w-3 text-neutral-500 pointer-events-none -ml-3" />
                      </div>

                      {/* Location Pill */}
                      {showLocationInput ? (
                        <div className="flex items-center gap-1 rounded-full bg-[#f2efe9] px-3 py-1 text-[12.5px]">
                          <MapPin className="h-3.5 w-3.5 text-neutral-600 shrink-0" />
                          <input
                            type="text"
                            value={composerLocation}
                            onChange={(e) => setComposerLocation(e.target.value)}
                            className="bg-transparent text-[12.5px] outline-none w-28 text-[#27272a]"
                            placeholder="Location..."
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => setShowLocationInput(false)}
                            className="text-neutral-400 hover:text-black ml-1 text-sm font-bold"
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowLocationInput(true)}
                          className="flex items-center gap-1.5 rounded-full bg-[#f2efe9] px-3.5 py-1.5 text-[12.5px] font-medium text-[#27272a] hover:bg-[#edeae3] transition cursor-pointer"
                        >
                          <MapPin className="h-3.5 w-3.5 text-neutral-600 shrink-0" />
                          <span>{composerLocation}</span>
                        </button>
                      )}
                    </div>

                    {/* Far Right: Preview Switch & Clean Collapse */}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setIsPreviewMode(!isPreviewMode)}
                        className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] sm:text-[12.5px] font-medium transition cursor-pointer ${
                          isPreviewMode
                            ? "bg-[#18181b] text-white shadow-xs"
                            : "bg-[#f2efe9] text-[#27272a] hover:bg-[#edeae3]"
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>{isPreviewMode ? "Editing" : "Preview"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (composerText.trim() || composerMediaList.length > 0) {
                            handleSaveDraft();
                          }
                          setIsComposerExpanded(false);
                        }}
                        title="Collapse"
                        className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-400 hover:bg-[#edeae3] hover:text-black transition"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Middle Row: Full Width Large Rounded Input Box */}
                  <div className="mt-3.5">
                    {isPreviewMode ? (
                      <div className="rounded-[22px] border border-dashed border-[#dcd8ce] bg-[#fbfaf8] p-4 text-[13.5px] leading-relaxed text-neutral-800 min-h-[96px]">
                        <p className="whitespace-pre-wrap">{composerText || "Preview text will show here..."}</p>
                        {selectedFeeling && (
                          <p className="mt-2 text-[12px] font-semibold text-amber-600">
                            — feeling {selectedFeeling}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="relative rounded-[22px] bg-[#f2efe9] px-4 py-3 sm:px-5 sm:py-3.5 focus-within:ring-1 focus-within:ring-[#1863dc]/40 transition min-h-[96px] flex flex-col justify-between">
                        <textarea
                          ref={composerInputRef}
                          data-post-composer
                          rows={3}
                          value={composerText}
                          onChange={(e) => setComposerText(e.target.value)}
                          placeholder="What's on your mind?"
                          className="w-full resize-none bg-transparent text-[14px] text-[#18181b] placeholder-[#71717a] outline-none"
                        />
                        <div className="flex items-center justify-end pt-1">
                          {isSubmittingPost || isUploadingMedia ? (
                            <Loader2 className="h-4 w-4 animate-spin text-[#1863dc]" />
                          ) : (
                            <Sparkles className="h-4 w-4 text-[#a1a1aa] transition-colors hover:text-amber-500" />
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Uploaded Media Preview Grid (Cloudinary attachments) */}
                  {composerMediaList.length > 0 && (
                    <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2 px-1">
                      {composerMediaList.map((media, idx) => (
                        <div
                          key={idx}
                          className="group relative h-28 overflow-hidden rounded-xl border border-black/5 bg-neutral-100"
                        >
                          <img
                            src={media.url}
                            alt="Uploaded preview"
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveComposerMedia(idx)}
                            className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black transition"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Selected Feeling Pill */}
                  {selectedFeeling && (
                    <div className="mt-2.5 flex items-center gap-2 px-1">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#fff5eb] border border-[#fbd8b5] px-2.5 py-0.5 text-[11px] font-medium text-[#b45309]">
                        <span>Feeling {selectedFeeling}</span>
                        <button
                          type="button"
                          onClick={() => setSelectedFeeling("")}
                          className="hover:text-black font-bold ml-0.5"
                        >
                          ×
                        </button>
                      </span>
                    </div>
                  )}

                  {/* Feelings Picker Popup */}
                  {showFeelingPicker && (
                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-[#fbfaf8] border border-[#ece8de] p-3 text-[12px] animate-fade-in">
                      {[
                        "✨ Grateful",
                        "☕ Cozy",
                        "📸 Inspired",
                        "🍵 Calm",
                        "🌿 Peaceful",
                        "🎧 In the Groove",
                        "🗼 Exploring",
                        "🎨 Creating",
                        "📚 Focused",
                      ].map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => {
                            setSelectedFeeling(f);
                            setShowFeelingPicker(false);
                          }}
                          className="rounded-lg p-2 text-left hover:bg-[#edeae3] transition"
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Hidden File Input for Cloudinary Uploads */}
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*,video/*"
                    className="hidden"
                    onChange={handleMediaUpload}
                  />

                  {/* Bottom Action Bar: Photo/Video, Feeling, Tag friends, Reel, Save Draft, Post */}
                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#f2eee4] pt-3 px-1">
                    <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isUploadingMedia}
                        className="flex items-center gap-1.5 text-[13px] font-medium text-[#27272a] hover:text-black transition disabled:opacity-50 cursor-pointer"
                      >
                        <ImageIcon className="h-4.5 w-4.5 text-[#10b981]" />
                        <span>{isUploadingMedia ? "Uploading..." : "Photo/Video"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowFeelingPicker(!showFeelingPicker)}
                        className="flex items-center gap-1.5 text-[13px] font-medium text-[#27272a] hover:text-black transition cursor-pointer"
                      >
                        <Smile className="h-4.5 w-4.5 text-[#f59e0b]" />
                        <span>Feeling</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setComposerText((t) => t + (t ? " " : "") + "@marcus_v @sarah_lin ");
                        }}
                        className="flex items-center gap-1.5 text-[13px] font-medium text-[#27272a] hover:text-black transition cursor-pointer"
                      >
                        <UserPlus className="h-4.5 w-4.5 text-[#2563eb]" />
                        <span>Tag friends</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setComposerText((t) => t + (t ? " " : "") + "#StapleReel ");
                        }}
                        className="flex items-center gap-1.5 text-[13px] font-medium text-[#27272a] hover:text-black transition cursor-pointer"
                      >
                        <Film className="h-4.5 w-4.5 text-[#ef4444]" />
                        <span>Reel</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-3 ml-auto">
                      <button
                        type="button"
                        onClick={handleSaveDraft}
                        disabled={!composerText.trim() && composerMediaList.length === 0}
                        className="text-[13px] font-medium text-[#9ca3af] hover:text-[#4b5563] transition disabled:opacity-40 cursor-pointer"
                      >
                        Save Draft
                      </button>

                      <button
                        type="submit"
                        disabled={
                          isSubmittingPost ||
                          isUploadingMedia ||
                          (!composerText.trim() && composerMediaList.length === 0)
                        }
                        className={`flex items-center gap-1.5 rounded-full px-6 py-2 text-[13.5px] font-semibold text-white transition-all ${
                          !composerText.trim() && composerMediaList.length === 0
                            ? "bg-[#808080] cursor-not-allowed opacity-90"
                            : "bg-[#18181b] hover:bg-black cursor-pointer shadow-xs active:scale-95"
                        }`}
                      >
                        {isSubmittingPost ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Posting...</span>
                          </>
                        ) : (
                          <span>Post</span>
                        )}
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            )}
          </div>

          {/* LOADING STATE */}
          {isLoadingFeed && (
            <div className="flex flex-col items-center justify-center rounded-[22px] border border-[#ece8de]/60 bg-white p-12 text-center shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
              <Loader2 className="h-6 w-6 animate-spin text-[#1863dc]" />
              <p className="mt-3 text-[13px] font-medium text-[#71717a]">
                Fetching feed from database...
              </p>
            </div>
          )}

          {/* ERROR STATE */}
          {!isLoadingFeed && feedError && posts.length === 0 && (
            <div className="flex flex-col items-center justify-center rounded-[22px] border border-red-200/80 bg-white p-10 text-center shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
              <p className="text-[14px] font-semibold text-[#18181b]">{feedError}</p>
              <button
                type="button"
                onClick={() => loadFeedData(1, { refresh: true })}
                className="mt-4 rounded-full bg-black px-5 py-2 text-[13px] font-semibold text-white transition hover:bg-neutral-800"
              >
                Retry
              </button>
            </div>
          )}

          {/* EMPTY STATE (Clean Initial Database State) */}
          {!isLoadingFeed && !feedError && posts.length === 0 && (
            <div className="flex flex-col items-center justify-center rounded-[22px] border border-[#ece8de]/60 bg-white p-10 sm:p-14 text-center shadow-[0_1px_3px_rgba(0,0,0,0.03)] animate-fade-in-slide">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#f4f2ea] text-[#71717a]">
                {feedTab === "following" ? (
                  <Users className="h-7 w-7 stroke-[1.5]" />
                ) : (
                  <Inbox className="h-7 w-7 stroke-[1.5]" />
                )}
              </div>

              <h3 className="mt-4 text-[18px] font-bold text-[#18181b]">
                {searchQuery
                  ? `No posts found for "${searchQuery}"`
                  : feedTab === "following"
                  ? "Your Following feed is clean"
                  : "No posts yet"}
              </h3>

              <p className="mt-1.5 max-w-[380px] text-[13px] leading-relaxed text-[#71717a]">
                {searchQuery
                  ? "Try searching for a different creator, keyword, or hashtag."
                  : feedTab === "following"
                  ? "Follow fellow visual artists, architects, or photographers in the sidebar to curate your personal stream."
                  : "Your database is initialized with zero posts. Be the first to share an essay, street photograph, or thoughts above!"}
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                {feedTab === "following" ? (
                  <button
                    type="button"
                    onClick={() => setFeedTab("for-you")}
                    className="rounded-full bg-black px-5 py-2.5 text-[13px] font-semibold text-white shadow-xs transition hover:bg-neutral-800"
                  >
                    Explore For You Feed
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      composerInputRef.current?.focus();
                      composerInputRef.current?.scrollIntoView({
                        behavior: "smooth",
                        block: "center",
                      });
                    }}
                    className="flex items-center gap-2 rounded-full bg-black px-5 py-2.5 text-[13px] font-semibold text-white shadow-xs transition hover:bg-neutral-800"
                  >
                    <PenTool className="h-4 w-4" />
                    <span>Create Your First Post</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* DYNAMIC POSTS STREAM (RENDERED STRICTLY FROM DATABASE) */}
          {!isLoadingFeed &&
            posts.map((post) => {
              const author = post.authorId || {};
              const isAuthorSelf =
                Boolean(
                  (author._id && user?._id && author._id === user._id) ||
                  (author.id && user?.id && author.id === user.id) ||
                  (author.username && user?.username && author.username.toLowerCase() === user.username.toLowerCase())
                );
              const isPlayingAudio = activeAudioPostId === post._id;

              return (
                <article
                  key={post._id}
                  onDoubleClick={(e) => handlePostDoubleClick(post._id, e)}
                  className="relative rounded-[22px] border border-[#ece8de]/60 bg-white p-5 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.03)] transition-all hover:shadow-[0_2px_8px_rgba(0,0,0,0.04)] animate-fade-in-slide overflow-hidden cursor-pointer select-none"
                >
                  {/* Instagram-style Flying Red Heart Overlay on Double-Click */}
                  {flyingHeartPostId === post._id && (
                    <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
                      <div className="animate-heart-pop-fly text-6xl sm:text-7xl select-none filter drop-shadow-[0_8px_24px_rgba(239,68,68,0.75)]">
                        ❤️
                      </div>
                    </div>
                  )}

                  {/* Header */}
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      {author.avatar ? (
                        <img
                          src={author.avatar}
                          alt={author.name}
                          onError={(e) => {
                            e.target.src =
                              author.fallbackAvatar || `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(author.username || "user")}`;
                          }}
                          className="h-9 w-9 rounded-full object-cover ring-1 ring-black/5"
                        />
                      ) : (
                        <div
                          className={`flex h-9 w-9 items-center justify-center rounded-full ${
                            post.authorId?.avatarBg || "bg-[#f87171]"
                          } text-white text-[12px] font-bold`}
                        >
                          {author.initials || "ST"}
                        </div>
                      )}

                      <div>
                        <div className="flex items-center gap-1.5 leading-tight">
                          <Link
                            to={`/u/${author.username || "curator"}`}
                            className="text-[13.5px] font-semibold text-[#18181b] hover:underline"
                          >
                            {author.name || author.username || "Curator"}
                          </Link>
                          {author.isVerified && (
                            <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#1863dc] text-white">
                              <Check className="h-2 w-2 stroke-[3]" />
                            </span>
                          )}
                          <span className="text-[12px] text-[#71717a]">
                            {author.username ? `@${author.username}` : ""}
                            {post.time || ""}
                          </span>
                        </div>
                        {post.location && (
                          <div className="mt-0.5 flex items-center gap-1 text-[11.5px] text-[#71717a]">
                            <MapPin className="h-3 w-3 stroke-[1.8] text-[#71717a]" />
                            <span>{post.location}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {post.isSuggested && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#f4f2ea] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#52525b]">
                          <Sparkles className="h-3 w-3 text-[#1863dc]" />
                          Suggested for you
                        </span>
                      )}
                      {post.badge && (
                        <span className="rounded-md bg-[#e7f7ed] px-2 py-0.5 text-[10px] font-bold tracking-wider text-[#2d7a4d]">
                          {post.badge}
                        </span>
                      )}

                      {/* Edit Button for own posts */}
                      {isAuthorSelf && (
                        <button
                          type="button"
                          onClick={() => setEditingPost(post)}
                          title="Edit post"
                          className="rounded-lg p-1 text-[#71717a] hover:text-black transition"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        aria-label="More options"
                        onClick={() => {
                          if (isAuthorSelf) {
                            handleOpenDeleteModal(post);
                          } else {
                            navigator.clipboard?.writeText(
                              window.location.origin + "/post/" + post._id
                            );
                            showToast("Post link copied to clipboard!");
                          }
                        }}
                        className="rounded-lg p-1 text-[#71717a] hover:text-black transition"
                      >
                        {isAuthorSelf ? (
                          <Trash2 className="h-4 w-4 text-[#ef4444]" />
                        ) : (
                          <MoreHorizontal className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Content Text */}
                  <div className="mt-3 space-y-1">
                    <p className="text-[13.5px] leading-[1.5] text-[#27272a] whitespace-pre-wrap">
                      {post.content}
                    </p>
                    {post.tags && post.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {post.tags.map((tag, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handleSelectTrending(tag)}
                            className="text-[12.5px] font-medium text-[#1863dc] hover:underline"
                          >
                            {tag}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Media Attachment (Supports Multiple Images via Cloudinary) */}
                  {post.media && post.media.length > 0 && (
                    <div
                      className={`mt-3.5 overflow-hidden rounded-2xl border border-[#e8e4da] bg-[#f4f5f0] ${
                        post.media.length > 1 ? "grid grid-cols-2 gap-1.5 p-1" : ""
                      }`}
                    >
                      {post.media.map((item, mIdx) => (
                        <div key={mIdx} className="relative overflow-hidden rounded-xl">
                          <img
                            src={item.url}
                            alt={item.alt || "Post Media"}
                            className={`w-full object-cover ${
                              post.media.length === 1 ? "h-auto max-h-[520px]" : "h-56"
                            }`}
                          />
                          {item.badge && (
                            <div className="absolute right-3 top-3 flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-xs">
                              <Camera className="h-3 w-3" />
                              <span>{item.badge}</span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Audio Card Widget */}
                  {post.audio && (
                    <div className="mt-3.5 flex items-center justify-between rounded-2xl bg-[#f2efe8] p-3 sm:p-3.5 transition-colors hover:bg-[#eae6dd]">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fae4af] text-[#b45309] shadow-2xs">
                          <Coffee className="h-4.5 w-4.5" />
                        </div>
                        <div>
                          <p className="text-[13px] font-semibold text-[#18181b]">
                            {post.audio.title}
                          </p>
                          <p className="text-[11.5px] text-[#71717a]">
                            {isPlayingAudio
                              ? "● Playing now (48kHz Lossless)"
                              : post.audio.subtitle}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleAudio(post._id)}
                        className="flex items-center gap-1.5 rounded-full border border-neutral-300/60 bg-white/90 px-3.5 py-1 text-[12px] font-medium text-[#18181b] shadow-2xs hover:bg-white active:scale-95"
                      >
                        {isPlayingAudio ? (
                          <>
                            <Pause className="h-3 w-3 fill-current" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3 fill-current" />
                            <span>Play</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Poll Card Widget */}
                  {post.poll && (
                    <div className="mt-3.5 space-y-2">
                      {post.poll.options.map((opt) => {
                        const total = post.poll.totalVotes || 1;
                        const pct = Math.round((opt.votes / total) * 100);
                        const isSelected = post.poll.selectedOption === opt.id;

                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleVotePoll(post._id, opt.id)}
                            className={`group relative flex w-full items-center justify-between overflow-hidden rounded-xl bg-[#f4f2ea] p-2.5 sm:p-3 text-left text-[13px] transition ${
                              isSelected ? "ring-1 ring-[#10b981]" : ""
                            }`}
                          >
                            <div
                              className={`absolute inset-y-0 left-0 transition-all duration-500 ${
                                isSelected ? "bg-[#d1ede1]" : "bg-[#e4e2da]"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                            <div className="relative z-10 flex items-center gap-2.5 font-medium text-[#18181b]">
                              <span className="flex h-5 w-5 items-center justify-center rounded-md bg-white/70 text-[10.5px] font-bold text-[#18181b]">
                                {opt.label || opt.id}
                              </span>
                              <span>{opt.text}</span>
                            </div>
                            <span className="relative z-10 font-bold text-[#18181b]">
                              {pct}%
                            </span>
                          </button>
                        );
                      })}

                      <div className="mt-2.5 flex items-center justify-between text-[11.5px] text-[#71717a]">
                        <span>
                          {post.poll.totalVotes?.toLocaleString()} votes •{" "}
                          {post.poll.expiresIn || "active"}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            showToast(`Total verified votes: ${post.poll.totalVotes}`)
                          }
                          className="font-medium text-[#1863dc] hover:underline"
                        >
                          See results breakdown
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Action Bar */}
                  <div className="mt-3.5 flex items-center justify-between text-[#3f3f46]">
                    <div className="flex items-center gap-4 sm:gap-5">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleLike(post._id)}
                          className={`flex items-center transition active:scale-90 ${
                            bouncingLikePostId === post._id ? "animate-like-bounce" : ""
                          }`}
                        >
                          <Heart
                            className={`h-5 w-5 transition-transform ${
                              post.isLiked
                                ? "fill-[#ef4444] text-[#ef4444] scale-110"
                                : "text-[#3f3f46] hover:text-black"
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => setLikesModalPostId(post._id)}
                          className="text-[12.5px] font-medium hover:underline"
                          title="View likes"
                        >
                          {post.likesCount || 0}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const nextOpen = !expandedComments[post._id];
                          setExpandedComments((prev) => ({
                            ...prev,
                            [post._id]: nextOpen,
                          }));
                          if (nextOpen) {
                            handleLoadComments(post._id, { page: 1 });
                          }
                        }}
                        className="flex items-center gap-1.5 transition hover:text-black active:scale-90"
                      >
                        <MessageCircle className="h-5 w-5" />
                        <span className="text-[12.5px] font-medium">
                          {post.commentsCount || 0}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          const url = window.location.origin + "/post/" + post._id;
                          if (navigator.share) {
                            try {
                              await navigator.share({ title: "Staple Post", url });
                              const res = await sharePost(post._id);
                              setPosts((prev) =>
                                prev.map((p) =>
                                  p._id === post._id ? { ...p, sharesCount: res.sharesCount } : p
                                )
                              );
                              return;
                            } catch (e) {}
                          }
                          navigator.clipboard?.writeText(url);
                          showToast("Link copied to clipboard!");
                        }}
                        className="flex items-center gap-1 transition hover:text-black active:scale-90"
                        title="Share post"
                      >
                        <Share2 className="h-4.5 w-4.5" />
                        {(post.sharesCount || 0) > 0 && (
                          <span className="text-[12px] font-medium">{post.sharesCount}</span>
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleBookmark(post._id)}
                      className="transition active:scale-90"
                    >
                      <Bookmark
                        className={`h-5 w-5 ${
                          post.isSaved
                            ? "fill-black text-black"
                            : "text-[#3f3f46] hover:text-black"
                        }`}
                      />
                    </button>
                  </div>

                  {/* Comments Controls & Sort */}
                  <div className="mt-2 flex items-center justify-between gap-2">
                    {post.commentsCount > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          const nextOpen = !expandedComments[post._id];
                          setExpandedComments((prev) => ({
                            ...prev,
                            [post._id]: nextOpen,
                          }));
                          if (nextOpen) {
                            handleLoadComments(post._id, { page: 1 });
                          }
                        }}
                        className="text-[12px] text-[#71717a] hover:underline"
                      >
                        {expandedComments[post._id]
                          ? "Hide comments"
                          : `View all ${post.commentsCount} comments`}
                      </button>
                    ) : (
                      <span />
                    )}

                    <div className="flex items-center gap-2">
                      {expandedComments[post._id] && (
                        <select
                          value={commentSortByPost[post._id] || "newest"}
                          onChange={(e) =>
                            handleLoadComments(post._id, { page: 1, sort: e.target.value })
                          }
                          aria-label="Sort comments"
                          className="rounded-lg border border-[#ece8de] bg-[#fbf9f5] px-2 py-0.5 text-[11px] text-[#52525b] outline-none"
                        >
                          <option value="newest">Newest</option>
                          <option value="top">Top</option>
                          <option value="oldest">Oldest</option>
                        </select>
                      )}
                      {isAuthorSelf && (
                        <button
                          type="button"
                          onClick={() => handleToggleCommentsDisabled(post)}
                          className="text-[11px] font-medium text-[#71717a] hover:text-black hover:underline"
                        >
                          {post.commentsDisabled ? "Enable comments" : "Disable comments"}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Render Comments & Threaded Replies */}
                  <div className="mt-2 space-y-2">
                    {loadingCommentsPostId === post._id && (
                      <div className="flex items-center gap-1.5 text-[12px] text-[#71717a]">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1863dc]" />
                        <span>Loading comments...</span>
                      </div>
                    )}

                    {(post.comments || []).map((comm, idx) => {
                      const isCommentAuthor =
                        comm.author?.userId === (user?.id || user?._id);
                      const canDeleteComment = isCommentAuthor || isAuthorSelf;

                      return (
                        <div key={comm._id || idx} className="group/comm text-[12.5px] text-[#27272a]">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <Link
                                to={`/u/${encodeURIComponent(comm.author?.username || "user")}`}
                                className="font-semibold text-black hover:underline"
                              >
                                {comm.author?.name || comm.author?.username || "User"}
                              </Link>{" "}
                              {editingCommentId === comm._id ? (
                                <div className="mt-1 flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={editingCommentText}
                                    maxLength={2000}
                                    onChange={(e) => setEditingCommentText(e.target.value)}
                                    className="flex-1 rounded-lg border border-[#ece8de] bg-[#fbf9f5] px-2.5 py-1 text-[12px] outline-none focus:border-black"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleSaveEditComment(post._id, comm._id)}
                                    className="rounded-lg bg-black px-2.5 py-1 text-[11px] font-semibold text-white"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingCommentId(null);
                                      setEditingCommentText("");
                                    }}
                                    className="text-[11px] text-[#71717a]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <RichText text={comm.content || comm.text || ""} />
                                  {comm.isEdited && (
                                    <span className="ml-1.5 text-[10.5px] text-[#a1a1aa]">(edited)</span>
                                  )}
                                </>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-2 text-[11px] text-neutral-500">
                              <button
                                type="button"
                                onClick={() => handleToggleCommentReaction(post._id, comm._id, "like")}
                                className={`flex items-center gap-0.5 hover:text-black ${
                                  comm.isLiked ? "text-rose-500 font-semibold" : ""
                                }`}
                              >
                                <Heart className={`h-3 w-3 ${comm.isLiked ? "fill-rose-500 text-rose-500" : ""}`} />
                                {(comm.likesCount || 0) > 0 && <span>{comm.likesCount}</span>}
                              </button>
                              {!post.commentsDisabled && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setActiveReplyBox(
                                      activeReplyBox === comm._id ? null : comm._id
                                    )
                                  }
                                  className="opacity-0 group-hover/comm:opacity-100 hover:text-black hover:underline transition"
                                >
                                  Reply
                                </button>
                              )}
                              {isCommentAuthor && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCommentId(comm._id);
                                    setEditingCommentText(comm.content || comm.text || "");
                                  }}
                                  className="opacity-0 group-hover/comm:opacity-100 hover:text-black transition"
                                >
                                  Edit
                                </button>
                              )}
                              {canDeleteComment && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteComment(post._id, comm._id)}
                                  className="opacity-0 group-hover/comm:opacity-100 hover:text-rose-600 transition"
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Threaded Replies */}
                          {comm.replies && comm.replies.length > 0 && (
                            <div className="ml-5 mt-1.5 space-y-1.5 border-l-2 border-[#ece8de] pl-2.5">
                              {comm.replies.map((reply, rIdx) => (
                                <div key={reply._id || rIdx} className="flex items-start justify-between gap-2 text-[12px]">
                                  <div>
                                    <Link
                                      to={`/u/${encodeURIComponent(reply.author?.username || "user")}`}
                                      className="font-semibold text-black hover:underline"
                                    >
                                      {reply.author?.name || reply.author?.username || "User"}
                                    </Link>{" "}
                                    <RichText text={reply.content || reply.text || ""} className="text-neutral-700" />
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[10.5px] text-neutral-400">
                                    <button
                                      type="button"
                                      onClick={() => handleToggleCommentReaction(post._id, reply._id, "like")}
                                      className={`flex items-center gap-0.5 ${reply.isLiked ? "text-rose-500" : ""}`}
                                    >
                                      <Heart className={`h-2.5 w-2.5 ${reply.isLiked ? "fill-rose-500 text-rose-500" : ""}`} />
                                      {(reply.likesCount || 0) > 0 && <span>{reply.likesCount}</span>}
                                    </button>
                                    {(reply.author?.userId === (user?.id || user?._id) || isAuthorSelf) && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteComment(post._id, reply._id)}
                                        className="hover:text-rose-600"
                                      >
                                        Delete
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                              {(comm.repliesCount || 0) > comm.replies.length && (
                                <button
                                  type="button"
                                  onClick={() => handleLoadReplies(post._id, comm._id)}
                                  className="text-[11px] font-medium text-[#1863dc] hover:underline"
                                >
                                  View all {comm.repliesCount} replies
                                </button>
                              )}
                            </div>
                          )}

                          {/* Reply Input Box */}
                          {activeReplyBox === comm._id && !post.commentsDisabled && (
                            <form
                              onSubmit={(e) => handleAddReply(post._id, comm._id, e)}
                              className="ml-5 mt-2 flex items-center gap-2"
                            >
                              <CornerDownRight className="h-3.5 w-3.5 text-neutral-400" />
                              <input
                                type="text"
                                maxLength={2000}
                                value={replyInputs[comm._id] || ""}
                                onChange={(e) =>
                                  setReplyInputs({
                                    ...replyInputs,
                                    [comm._id]: e.target.value,
                                  })
                                }
                                placeholder={`Reply to ${comm.author?.name || "comment"}...`}
                                className="flex-1 rounded-full border border-[#ece8de] bg-[#fbf9f5] px-3 py-1 text-[12px] outline-none focus:border-black"
                              />
                              <button
                                type="submit"
                                disabled={!replyInputs[comm._id]?.trim()}
                                className="rounded-full bg-black px-3 py-1 text-[11.5px] font-semibold text-white disabled:opacity-40"
                              >
                                Send
                              </button>
                            </form>
                          )}
                        </div>
                      );
                    })}

                    {expandedComments[post._id] && commentHasMoreByPost[post._id] && (
                      <button
                        type="button"
                        onClick={() =>
                          handleLoadComments(post._id, {
                            page: (commentPageByPost[post._id] || 1) + 1,
                            append: true,
                          })
                        }
                        className="text-[11.5px] font-semibold text-[#1863dc] hover:underline"
                      >
                        Load more comments
                      </button>
                    )}
                  </div>

                  {/* Inline Comment Input Box or Disabled Notice */}
                  {post.commentsDisabled ? (
                    <div className="mt-2.5 border-t border-[#f4f1ea] pt-2 text-center text-[12px] text-[#71717a]">
                      Comments are turned off for this post.
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => handleAddComment(post._id, e)}
                      className="mt-2.5 flex items-center justify-between gap-2.5 border-t border-[#f4f1ea] pt-2"
                    >
                      <div className="flex flex-1 items-center gap-2">
                        <img
                          src={
                            user?.avatar ||
                            `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(user?.username || "user")}`
                          }
                          alt={user?.name || user?.username || "Curator"}
                          className="h-5 w-5 rounded-full object-cover"
                        />
                        <input
                          type="text"
                          maxLength={2000}
                          value={commentInputs[post._id] || ""}
                          onChange={(e) =>
                            setCommentInputs({
                              ...commentInputs,
                              [post._id]: e.target.value,
                            })
                          }
                          placeholder="Add a comment... (@mention, #tag)"
                          className="w-full bg-transparent text-[12.5px] text-[#18181b] placeholder-[#a1a1aa] outline-none"
                        />
                      </div>
                      {(commentInputs[post._id]?.length || 0) > 1500 && (
                        <span className="text-[10.5px] text-[#71717a]">
                          {commentInputs[post._id].length}/2000
                        </span>
                      )}
                      <button
                        type="submit"
                        disabled={!commentInputs[post._id]?.trim()}
                        className="text-[12.5px] font-semibold text-[#1863dc] disabled:opacity-40 hover:underline"
                      >
                        Post
                      </button>
                    </form>
                  )}
                </article>
              );
            })}

          {/* INFINITE SCROLL SENTINEL & FOOTER */}
          {!isLoadingFeed && posts.length > 0 && (
            <div ref={loadMoreRef} className="flex flex-col items-center justify-center py-6 text-center">
              {isLoadingMore ? (
                <div className="flex items-center gap-2 text-[13px] font-medium text-[#71717a]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#1863dc]" />
                  <span>Loading more posts...</span>
                </div>
              ) : feedError ? (
                <button
                  type="button"
                  onClick={() => loadFeedData(page + 1, { append: true })}
                  className="rounded-full border border-[#e5e2d8] bg-white px-4 py-1.5 text-[12.5px] font-semibold text-[#18181b] hover:bg-[#f4f2ea]"
                >
                  Retry loading more
                </button>
              ) : !hasMore ? (
                <p className="text-[12.5px] font-medium text-[#71717a]">
                  You&apos;re all caught up
                </p>
              ) : null}
            </div>
          )}
        </section>

        {/* RIGHT WIDGETS COLUMN (Desktop): Broad, spacious, and sticky (does NOT scroll) */}
        <aside className="sticky top-0 self-start hidden h-screen w-[330px] xl:w-[350px] shrink-0 space-y-3.5 xl:flex xl:flex-col overflow-hidden pb-6">
          {/* SEARCH BAR & SUGGESTIONS */}
          <div className="relative">
            <div className="relative flex items-center rounded-full border border-[#ece8de]/60 bg-white px-4 py-2.5 shadow-[0_1px_3px_rgba(0,0,0,0.03)] focus-within:border-neutral-400">
              <Search className="h-4 w-4 text-[#71717a]" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setIsSearchFocused(true)}
                onBlur={() => setTimeout(() => setIsSearchFocused(false), 250)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search friends, reels, places..."
                className="ml-2.5 w-full bg-transparent text-[13px] text-[#18181b] placeholder-[#71717a] outline-none"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setMatchingPeople([]);
                  }}
                  className="text-[#71717a] hover:text-black"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <kbd className="rounded bg-[#f0eee9] px-2 py-0.5 font-mono text-[10.5px] text-[#71717a]">
                  ⌘K
                </kbd>
              )}
            </div>

            {/* People search results dropdown */}
            {searchQuery.trim().length > 0 && isSearchFocused && (
              <div className="absolute top-12 inset-x-0 z-40 max-h-80 overflow-y-auto rounded-2xl border border-[#ece8de] bg-white p-2 shadow-2xl animate-fade-in no-scrollbar">
                <div className="px-3 py-1.5 text-[11px] font-semibold tracking-wider text-neutral-400 uppercase">
                  People & Accounts
                </div>
                {isSearchingPeople ? (
                  <div className="flex items-center justify-center p-4 text-xs text-neutral-400">
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Searching people...
                  </div>
                ) : matchingPeople.length > 0 ? (
                  <div className="space-y-1">
                    {matchingPeople.map((person) => (
                      <div
                        key={person.id}
                        onMouseDown={() => navigate(`/profile/${person.username}`)}
                        className="flex items-center justify-between gap-3 p-2 rounded-xl hover:bg-[#faf9f5] cursor-pointer transition"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={person.avatar}
                            alt={person.name}
                            onError={(e) => {
                              e.target.src = "/default-avatar.svg";
                            }}
                            className="h-8 w-8 rounded-full object-cover shrink-0 ring-1 ring-black/5"
                          />
                          <div className="min-w-0">
                            <p className="text-[13px] font-semibold text-neutral-900 truncate">
                              {person.name}
                            </p>
                            <p className="text-[11.5px] text-neutral-500 truncate">
                              @{person.username}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onMouseDown={(e) => handleToggleFollow(person, e)}
                          className={`rounded-full px-3 py-1 text-xs font-semibold shrink-0 transition active:scale-95 ${
                            person.isFollowing
                              ? "bg-[#b8ede0] text-[#00201b]"
                              : "bg-[#f0eee9] text-[#1b1c19] hover:bg-black hover:text-white"
                          }`}
                        >
                          {person.isFollowing ? "Following" : "Follow"}
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-3 text-center text-xs text-neutral-500">
                    No people found matching "{searchQuery}"
                  </div>
                )}
              </div>
            )}

            {/* Search helper */}
            {isSearchFocused && !searchQuery && (
              <div className="absolute top-12 inset-x-0 z-30 rounded-2xl border border-[#ece8de] bg-white p-3 text-xs text-[#71717a] shadow-xl animate-fade-in">
                Search posts by caption, tag, or creator.
              </div>
            )}
          </div>

          {/* PEOPLE YOU MAY KNOW (DATABASE BACKED) */}
          <div className="rounded-[22px] border border-[#ece8de]/60 bg-white p-5 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <div className="flex items-center justify-between pb-3.5">
              <h2 className="text-[15px] font-bold text-[#18181b]">
                People You May Know
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDiscoverPeople(true)}
                  aria-label="Discover people"
                  title="Discover People"
                  className="flex h-6 w-6 items-center justify-center rounded-full bg-[#f4f2ea] text-[#18181b] hover:bg-[#e5e2d8] transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowDiscoverPeople(true)}
                  className="text-[12px] font-semibold text-[#1863dc] hover:underline"
                >
                  See All
                </button>
              </div>
            </div>

            <div className="space-y-3.5">
              {people.slice(0, 3).map((person) => (
                <div key={person.id} className="group/item flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <Link to={`/u/${person.username || person.id}`}>
                      {person.avatar ? (
                        <img
                          src={person.avatar}
                          alt={person.name}
                          onError={(e) => {
                            e.currentTarget.src = person.fallback || "/default-avatar.svg";
                          }}
                          className="h-8.5 w-8.5 rounded-full object-cover ring-1 ring-black/5"
                        />
                      ) : (
                        <div className="flex h-8.5 w-8.5 items-center justify-center rounded-full bg-gradient-to-tr from-[#9333ea] to-[#ec4899] text-[10.5px] font-bold text-white">
                          {person.initials || "KV"}
                        </div>
                      )}
                    </Link>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Link
                          to={`/u/${person.username || person.id}`}
                          className="truncate text-[13px] font-semibold text-[#18181b] hover:underline"
                        >
                          {person.name}
                        </Link>
                        {person.isVerified && (
                          <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#1863dc] text-white">
                            <Check className="h-2 w-2 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <span className="block truncate text-[11.5px] text-[#71717a]">
                        {person.subtitle}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleSuggestedFollow(person.id)}
                      className={`rounded-full px-3.5 py-1 text-[12px] font-semibold transition active:scale-95 ${
                        person.isFollowing
                          ? "bg-[#edeae3] text-[#18181b]"
                          : person.id === "karan"
                          ? "bg-black text-white hover:bg-neutral-800"
                          : "bg-[#1863dc] text-white hover:bg-blue-600"
                      }`}
                    >
                      {person.isFollowing ? "Following" : "Follow"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDismissPerson(person.id)}
                      title="Dismiss"
                      className="opacity-0 group-hover/item:opacity-100 text-neutral-400 hover:text-black transition"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* TRENDING TAGS (DYNAMICALLY DERIVED FROM DATABASE POSTS) */}
          <div className="rounded-[22px] border border-[#ece8de]/60 bg-white p-5 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <div className="flex items-center justify-between pb-3.5">
              <h2 className="text-[15px] font-bold text-[#18181b]">
                Trending Tags & Sounds
              </h2>
              <TrendingUp className="h-4.5 w-4.5 text-[#71717a]" />
            </div>

            {trending.length === 0 ? (
              <p className="text-[12px] leading-relaxed text-[#8e8e93]">
                No trending hashtags yet. Include{" "}
                <span className="font-semibold text-black">#tags</span> in your posts to
                start community trends!
              </p>
            ) : (
              <div className="space-y-3">
                {trending.map((trend) => (
                  <button
                    key={trend.id}
                    type="button"
                    onClick={() => handleSelectTrending(trend.tag)}
                    className="group flex w-full flex-col text-left transition"
                  >
                    <span className="text-[13px] font-semibold text-[#18181b] group-hover:text-[#1863dc] transition">
                      {trend.tag}
                    </span>
                    <span className="text-[11.5px] text-[#71717a]">
                      {trend.count}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* SUGGESTED GROUPS (DATABASE BACKED) */}
          <div className="rounded-[22px] border border-[#ece8de]/60 bg-white p-5 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <div className="flex items-center justify-between pb-3.5">
              <h2 className="text-[15px] font-bold text-[#18181b]">
                Suggested Groups
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateGroupModal(true)}
                title="Create Group"
                className="flex items-center gap-1 text-[12px] font-semibold text-[#1863dc] hover:underline"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New</span>
              </button>
            </div>

            <div className="space-y-3.5">
              {groups.slice(0, 2).map((group) => (
                <div key={group.id} className="flex items-center justify-between">
                  <div
                    onClick={() => setSelectedGroup(group)}
                    className="flex items-center gap-3 min-w-0 cursor-pointer"
                  >
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-xl shrink-0 ${
                        group.id === "photo"
                          ? "bg-[#e6f4ea] text-[#2d7a4d]"
                          : "bg-[#feedde] text-[#c05621]"
                      }`}
                    >
                      {group.id === "photo" ? (
                        <Camera className="h-4.5 w-4.5" />
                      ) : (
                        <Footprints className="h-4.5 w-4.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="truncate text-[13px] font-semibold text-[#18181b] hover:underline block">
                        {group.name}
                      </span>
                      <span className="block truncate text-[11.5px] text-[#71717a]">
                        {group.members}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleGroup(group.id)}
                    className={`rounded-full px-3.5 py-1 text-[12px] font-semibold transition active:scale-95 shrink-0 ${
                      group.joined
                        ? "bg-black text-white"
                        : "bg-[#edeae3] text-[#18181b] hover:bg-[#e4e0d6]"
                    }`}
                  >
                    {group.joined ? "Joined" : "Join"}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* FOOTER */}
          <footer className="space-y-1.5 px-1 text-[11.5px] text-[#8e8e93]">
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              <a href="#" className="hover:underline">
                Privacy
              </a>
              <a href="#" className="hover:underline">
                Terms
              </a>
              <a href="#" className="hover:underline">
                Advertising
              </a>
              <a href="#" className="hover:underline">
                Cookies
              </a>
              <a href="#" className="hover:underline">
                More
              </a>
            </div>
            <p>Staple Social © 2026 • Connect with friends & the world</p>
          </footer>
        </aside>
      </div>

      {/* FULL-SCREEN STORY VIEWER MODAL */}
      {viewerStoryIndex !== null && (
        <StoryViewerModal
          tray={storiesTray}
          initialTrayIdx={viewerStoryIndex}
          currentUser={user}
          onClose={() => setViewerStoryIndex(null)}
          onDeleteStory={handleDeleteOwnStory}
          onReply={(storyId, text) => {
            showToast("Story reply sent!");
          }}
        />
      )}

      {/* STORY UPLOAD MODAL */}
      <StoryUploadModal
        isOpen={showStoryUploadModal}
        currentUser={user}
        onClose={() => setShowStoryUploadModal(false)}
        onStoryCreated={(newStory) => {
          setStories((prev) => [...prev, newStory]);
          showToast("Story added to carousel!");
        }}
      />

      {/* GROUP DETAILS MODAL */}
      <GroupDetailsModal
        group={selectedGroup}
        isOpen={!!selectedGroup}
        onClose={() => setSelectedGroup(null)}
        onToggleJoin={(gId) => {
          handleToggleGroup(gId);
          setSelectedGroup((prev) =>
            prev && prev.id === gId ? { ...prev, joined: !prev.joined } : prev
          );
        }}
        onOpenCreateGroup={() => setShowCreateGroupModal(true)}
      />

      {/* CREATE GROUP MODAL */}
      <CreateGroupModal
        isOpen={showCreateGroupModal}
        onClose={() => setShowCreateGroupModal(false)}
        onGroupCreated={(newGrp) => {
          setGroups((prev) => [newGrp, ...prev]);
          showToast(`Group "${newGrp.name}" created!`);
        }}
      />

      {/* EDIT POST MODAL */}
      <EditPostModal
        post={editingPost}
        isOpen={!!editingPost}
        onClose={() => setEditingPost(null)}
        onPostUpdated={(updated) => {
          setPosts((prev) =>
            prev.map((p) => (p._id === updated._id ? { ...p, ...updated } : p))
          );
          showToast("Post updated in database!");
          loadSidebarData();
        }}
      />

      {/* DELETE POST MODAL (Hold to Delete) */}
      <DeletePostModal
        isOpen={!!deletingPost}
        post={deletingPost}
        onClose={() => setDeletingPost(null)}
        onConfirmDelete={handleConfirmDeletePost}
      />

      {/* LIKES LIST MODAL */}
      <LikesModal
        postId={likesModalPostId}
        isOpen={!!likesModalPostId}
        onClose={() => setLikesModalPostId(null)}
      />

      {/* DISCOVER PEOPLE MODAL */}
      <DiscoverPeopleModal
        isOpen={showDiscoverPeople}
        onClose={() => setShowDiscoverPeople(false)}
      />
    </div>
  );
}
