import React, { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Heart,
  MessageCircle,
  UserPlus,
  Check,
  X,
  Tag,
  Users,
  CornerDownRight,
  Send,
  Trash2,
  Loader2,
  Bell,
  ArrowRight,
  MoreHorizontal,
  Settings,
  RefreshCw,
} from "lucide-react";
import {
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
  deleteNotification,
  clearAllNotifications,
  respondFollowRequestFromNotif,
  fetchNotificationSidebar,
  fetchNotifPrefs,
  updateNotifPrefs,
} from "./notification.api";
import { toggleFollowUser } from "../users/profile.api";
import DeleteNotificationModal from "./DeleteNotificationModal";
import { useSocket } from "../../context/SocketContext";

// ─── Helpers ──────────────────────────────────────────────────────────────────
const timeAgo = (dateStr) => {
  if (!dateStr) return "";
  const diff = Date.now() - new Date(dateStr).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  const w = Math.floor(d / 7);
  if (w < 5) return `${w}w`;
  return new Date(dateStr).toLocaleDateString();
};

const avatarSrc = (actor) =>
  actor?.avatar || actor?.profilePicture || "/default-avatar.svg";

const actorUsername = (actor) => actor?.username || "someone";
const actorName = (actor) => actor?.fullName || actor?.username || "Someone";

// ─── Notification description builder ────────────────────────────────────────
const describeNotification = (n) => {
  const actor = n.actorId;
  const name = actorName(actor);
  switch (n.type) {
    case "FOLLOW":
      return `${name} started following you.`;
    case "FOLLOW_REQUEST":
      return `${name} requested to follow you.`;
    case "FOLLOW_ACCEPT":
      return `${name} accepted your follow request.`;
    case "LIKE":
      return `${name} liked your post.`;
    case "COMMENT":
      return `${name} commented on your post.`;
    case "REPLY":
      return `${name} replied to your comment.`;
    case "MENTION":
      return `${name} mentioned you in a post.`;
    case "COMMENT_LIKE":
      return `${name} liked your comment.`;
    case "MESSAGE":
      return `${name} sent you a message.`;
    default:
      return `New activity from ${name}.`;
  }
};

// ─── Tab definitions ──────────────────────────────────────────────────────────
const TABS = [
  { id: "all", label: "All" },
  { id: "following", label: "Following" },
  { id: "likes", label: "Likes" },
  { id: "comments", label: "Comments" },
  { id: "mentions", label: "Mentions" },
];

// ─── Notification type → icon ─────────────────────────────────────────────────
const NotifIcon = ({ type }) => {
  const cls = "w-4 h-4";
  switch (type) {
    case "FOLLOW":
    case "FOLLOW_ACCEPT":
      return <UserPlus className={cls} />;
    case "FOLLOW_REQUEST":
      return <Users className={cls} />;
    case "LIKE":
    case "COMMENT_LIKE":
      return <Heart className={`${cls} text-rose-500`} />;
    case "COMMENT":
    case "REPLY":
      return <MessageCircle className={`${cls} text-blue-500`} />;
    case "MENTION":
      return <Tag className={`${cls} text-violet-500`} />;
    case "MESSAGE":
      return <Send className={`${cls} text-sky-500`} />;
    default:
      return <Bell className={cls} />;
  }
};

// ─── Thumbnail for post-related notifications ─────────────────────────────────
const PostThumbnail = ({ entityId }) => {
  if (!entityId) return null;
  const media =
    entityId?.media?.[0] ||
    entityId?.thumbnailUrl ||
    entityId?.media ||
    null;
  if (!media) return null;
  const src = typeof media === "string" ? media : media?.url || media?.thumbnail;
  if (!src) return null;
  return (
    <img
      src={src}
      alt="post"
      className="w-12 h-12 rounded-lg object-cover flex-shrink-0 border border-[#e8e2d9]"
      onError={(e) => { e.target.style.display = "none"; }}
    />
  );
};

// ─── Single notification row ──────────────────────────────────────────────────
const NotificationItem = ({ notif, onRead, onDelete, onFollowAction }) => {
  const actor = notif.actorId;
  const username = actorUsername(actor);
  const navigate = useNavigate();
  const [actionPending, setActionPending] = useState(false);
  const [localStatus, setLocalStatus] = useState(null); // "accepted" | "rejected"

  const isPostRelated = ["LIKE", "COMMENT", "REPLY", "MENTION", "COMMENT_LIKE"].includes(notif.type);

  const handleClick = async () => {
    if (!notif.isRead) await onRead(notif._id);

    if (notif.type === "FOLLOW" || notif.type === "FOLLOW_ACCEPT" || notif.type === "FOLLOW_REQUEST") {
      navigate(`/u/${username}`);
    } else if (isPostRelated && notif.entityId?._id) {
      navigate(`/post/${notif.entityId._id}`);
    } else if (notif.type === "MESSAGE" && notif.conversationId) {
      navigate(`/messages?conv=${notif.conversationId}`);
    }
  };

  const handleFollowResponse = async (action) => {
    setActionPending(true);
    try {
      await onFollowAction(notif._id, action);
      setLocalStatus(action === "accept" ? "accepted" : "rejected");
    } catch {}
    setActionPending(false);
  };

  return (
    <div
      className={`flex items-start gap-3 px-4 py-3 rounded-xl transition-colors cursor-pointer group ${
        notif.isRead ? "bg-transparent" : "bg-blue-50/40"
      } hover:bg-[#f5f1eb]`}
      onClick={handleClick}
    >
      {/* Actor avatar */}
      <div className="relative flex-shrink-0">
        <img
          src={avatarSrc(actor)}
          alt={username}
          className="w-10 h-10 rounded-full object-cover border border-[#e8e2d9]"
          onError={(e) => { e.target.src = "/default-avatar.svg"; }}
        />
        <span className="absolute -bottom-1 -right-1 bg-white rounded-full p-0.5 shadow-sm border border-[#e8e2d9]">
          <NotifIcon type={notif.type} />
        </span>
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <p className="text-sm text-[#18181b] leading-snug">
          <Link
            to={`/u/${username}`}
            className="font-semibold hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            @{username}
          </Link>{" "}
          <span className="font-normal">{describeNotification(notif).replace(actorName(actor), "").trim()}</span>
        </p>
        <span className="text-xs text-[#71717a] mt-0.5 block">{timeAgo(notif.createdAt)}</span>

        {/* Follow request action buttons */}
        {notif.type === "FOLLOW_REQUEST" && !localStatus && (
          <div className="flex gap-2 mt-2" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => handleFollowResponse("accept")}
              disabled={actionPending}
              className="px-4 py-1.5 bg-[#1863dc] text-white text-xs font-semibold rounded-lg hover:bg-[#1554c0] disabled:opacity-60 transition-colors"
            >
              {actionPending ? <Loader2 className="w-3 h-3 animate-spin inline" /> : "Accept"}
            </button>
            <button
              onClick={() => handleFollowResponse("reject")}
              disabled={actionPending}
              className="px-4 py-1.5 bg-[#f0ece6] text-[#18181b] text-xs font-semibold rounded-lg hover:bg-[#e8e2d9] disabled:opacity-60 transition-colors"
            >
              Delete
            </button>
          </div>
        )}
        {notif.type === "FOLLOW_REQUEST" && localStatus === "accepted" && (
          <span className="text-xs text-emerald-600 mt-1 block font-medium">✓ Accepted</span>
        )}
        {notif.type === "FOLLOW_REQUEST" && localStatus === "rejected" && (
          <span className="text-xs text-[#71717a] mt-1 block">Deleted</span>
        )}
      </div>

      {/* Post thumbnail */}
      <PostThumbnail entityId={notif.entityId} />

      {/* Unread dot + delete */}
      <div className="flex flex-col items-center gap-2 flex-shrink-0">
        {!notif.isRead && (
          <span className="w-2 h-2 rounded-full bg-[#1863dc] flex-shrink-0 mt-1" />
        )}
        <button
          className="opacity-0 group-hover:opacity-100 p-1 rounded-full hover:bg-[#e8e2d9] transition-all"
          onClick={(e) => { e.stopPropagation(); onDelete(notif._id); }}
          title="Delete notification"
        >
          <X className="w-3.5 h-3.5 text-[#71717a]" />
        </button>
      </div>
    </div>
  );
};

// ─── Skeleton loader ──────────────────────────────────────────────────────────
const NotifSkeleton = () => (
  <div className="flex items-start gap-3 px-4 py-3 animate-pulse">
    <div className="w-10 h-10 rounded-full bg-[#e8e2d9] flex-shrink-0" />
    <div className="flex-1 space-y-2">
      <div className="h-3.5 bg-[#e8e2d9] rounded w-3/4" />
      <div className="h-3 bg-[#e8e2d9] rounded w-1/3" />
    </div>
  </div>
);

// ─── Follow request sidebar card ──────────────────────────────────────────────
const FollowRequestCard = ({ req, onAction }) => {
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(null);

  const handle = async (action) => {
    setPending(true);
    try { await onAction(req.id, action); setDone(action); } catch {}
    setPending(false);
  };

  if (done) return (
    <div className="flex items-center gap-2 px-3 py-2">
      <img src={req.avatar} alt={req.username} className="w-8 h-8 rounded-full object-cover" onError={(e) => { e.target.src = "/default-avatar.svg"; }} />
      <span className="text-xs text-[#71717a]">
        {done === "accept" ? "✓ Accepted" : "Deleted"}
      </span>
    </div>
  );

  return (
    <div className="flex items-center gap-2 px-3 py-2">
      <Link to={`/u/${req.username}`}>
        <img src={req.avatar} alt={req.username} className="w-8 h-8 rounded-full object-cover border border-[#e8e2d9]" onError={(e) => { e.target.src = "/default-avatar.svg"; }} />
      </Link>
      <div className="flex-1 min-w-0">
        <Link to={`/u/${req.username}`} className="text-xs font-semibold text-[#18181b] hover:underline truncate block">@{req.username}</Link>
        <span className="text-[11px] text-[#71717a]">wants to follow you</span>
      </div>
      <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => handle("accept")} disabled={pending} className="px-2 py-1 bg-[#1863dc] text-white text-[11px] font-semibold rounded-md hover:bg-[#1554c0] disabled:opacity-60">
          {pending ? <Loader2 className="w-3 h-3 animate-spin" /> : "✓"}
        </button>
        <button onClick={() => handle("reject")} disabled={pending} className="px-2 py-1 bg-[#f0ece6] text-[#18181b] text-[11px] font-semibold rounded-md hover:bg-[#e8e2d9] disabled:opacity-60">✕</button>
      </div>
    </div>
  );
};

// ─── Suggested account card ───────────────────────────────────────────────────
const SuggestedCard = ({ user }) => {
  const [following, setFollowing] = useState(user.isFollowing);
  const [loading, setLoading] = useState(false);

  const toggle = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await toggleFollowUser(user.id);
      setFollowing((f) => !f);
    } catch {}
    setLoading(false);
  };

  return (
    <div className="flex items-center gap-2 px-3 py-2">
      <Link to={`/u/${user.username}`}>
        <img src={user.avatar} alt={user.username} className="w-8 h-8 rounded-full object-cover border border-[#e8e2d9]" onError={(e) => { e.target.src = "/default-avatar.svg"; }} />
      </Link>
      <div className="flex-1 min-w-0">
        <Link to={`/u/${user.username}`} className="text-xs font-semibold text-[#18181b] hover:underline truncate block">@{user.username}</Link>
        <span className="text-[11px] text-[#71717a]">{user.followersCount?.toLocaleString() || 0} followers</span>
      </div>
      <button
        onClick={toggle}
        disabled={loading}
        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors disabled:opacity-60 ${
          following ? "bg-[#f0ece6] text-[#18181b] hover:bg-[#e8e2d9]" : "bg-[#1863dc] text-white hover:bg-[#1554c0]"
        }`}
      >
        {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : following ? "Following" : "Follow"}
      </button>
    </div>
  );
};

// ─── Notification Preferences Panel ──────────────────────────────────────────
const PREF_LABELS = {
  newFollowers: "New followers",
  followRequests: "Follow requests",
  postLikes: "Post likes",
  comments: "Comments",
  mentions: "Mentions & tags",
  messages: "Messages",
  messageRequests: "Message requests",
};

const PrefsPanel = ({ onClose }) => {
  const [prefs, setPrefs] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchNotifPrefs().then(setPrefs).catch(() => {});
  }, []);

  const toggle = (key) => setPrefs((p) => ({ ...p, [key]: !p[key] }));

  const save = async () => {
    setSaving(true);
    try { await updateNotifPrefs(prefs); } catch {}
    setSaving(false);
    onClose();
  };

  if (!prefs) return (
    <div className="p-6 flex items-center justify-center">
      <Loader2 className="w-5 h-5 animate-spin text-[#71717a]" />
    </div>
  );

  return (
    <div className="bg-white rounded-2xl border border-[#e8e2d9] p-5 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold text-[#18181b]">Notification Preferences</h3>
        <button onClick={onClose} className="p-1 rounded-full hover:bg-[#f0ece6]"><X className="w-4 h-4" /></button>
      </div>
      <div className="space-y-3">
        {Object.entries(PREF_LABELS).map(([key, label]) => (
          <label key={key} className="flex items-center justify-between cursor-pointer">
            <span className="text-sm text-[#18181b]">{label}</span>
            <button
              role="switch"
              aria-checked={prefs[key]}
              onClick={() => toggle(key)}
              className={`relative w-10 h-5 rounded-full transition-colors ${prefs[key] ? "bg-[#1863dc]" : "bg-[#d4cfc8]"}`}
            >
              <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${prefs[key] ? "translate-x-5" : "translate-x-0"}`} />
            </button>
          </label>
        ))}
      </div>
      <button
        onClick={save}
        disabled={saving}
        className="mt-5 w-full py-2 bg-[#1863dc] text-white text-sm font-semibold rounded-xl hover:bg-[#1554c0] disabled:opacity-60 transition-colors"
      >
        {saving ? <Loader2 className="w-4 h-4 animate-spin inline" /> : "Save preferences"}
      </button>
    </div>
  );
};

// ─── Main page ────────────────────────────────────────────────────────────────
export default function NotificationPage() {
  const { setUnreadCount: setSocketUnreadCount } = useSocket();
  const [activeTab, setActiveTab] = useState("all");
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sidebarData, setSidebarData] = useState({ followRequests: [], suggestedAccounts: [] });
  const [deleteModal, setDeleteModal] = useState({ open: false, id: null });
  const [showPrefs, setShowPrefs] = useState(false);

  // ── Load notifications ──────────────────────────────────────────────────────
  const loadNotifications = useCallback(async (tab, cursor = null, append = false) => {
    if (!append) setIsLoading(true);
    else setLoadingMore(true);

    try {
      const res = await fetchNotifications(tab, cursor);
      const list = res.notifications || [];
      setItems((prev) => append ? [...prev, ...list] : list);
      setHasMore(res.hasMore || false);
      setNextCursor(res.nextCursor || null);
    } catch (err) {
      console.error("Failed to load notifications", err);
    } finally {
      setIsLoading(false);
      setLoadingMore(false);
    }
  }, []);

  // ── Load sidebar ─────────────────────────────────────────────────────────────
  const loadSidebar = useCallback(async () => {
    try {
      const data = await fetchNotificationSidebar();
      setSidebarData({
        followRequests: data.followRequests || [],
        suggestedAccounts: data.suggestedAccounts || [],
      });
    } catch {}
  }, []);

  // ── Load unread count ─────────────────────────────────────────────────────────
  const loadUnreadCount = useCallback(async () => {
    try {
      const count = await fetchUnreadCount();
      setUnreadCount(count);
      setSocketUnreadCount(count);
    } catch {}
  }, [setSocketUnreadCount]);

  useEffect(() => {
    loadUnreadCount();
    loadSidebar();
  }, [loadUnreadCount, loadSidebar]);

  useEffect(() => {
    setItems([]);
    setNextCursor(null);
    setHasMore(false);
    loadNotifications(activeTab);
  }, [activeTab, loadNotifications]);

  // ── Handlers ──────────────────────────────────────────────────────────────────
  const handleRead = async (id) => {
    try {
      await markNotificationRead(id);
      setItems((prev) => prev.map((n) => n._id === id ? { ...n, isRead: true } : n));
      setUnreadCount((c) => Math.max(0, c - 1));
      setSocketUnreadCount((c) => Math.max(0, c - 1));
    } catch {}
  };

  const handleDelete = async (id) => {
    try {
      await deleteNotification(id);
      const wasUnread = items.find((n) => n._id === id && !n.isRead);
      setItems((prev) => prev.filter((n) => n._id !== id));
      if (wasUnread) {
        setUnreadCount((c) => Math.max(0, c - 1));
        setSocketUnreadCount((c) => Math.max(0, c - 1));
      }
    } catch {}
    setDeleteModal({ open: false, id: null });
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsRead();
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
      setSocketUnreadCount(0);
    } catch {}
  };

  const handleClearAll = async () => {
    try {
      await clearAllNotifications();
      setItems([]);
      setUnreadCount(0);
      setSocketUnreadCount(0);
    } catch {}
  };

  const handleFollowAction = async (notifId, action) => {
    await respondFollowRequestFromNotif(notifId, action);
    // Refresh notifications and unread count
    await loadNotifications(activeTab);
    await loadUnreadCount();
    await loadSidebar();
  };

  const handleSidebarFollowAction = async (reqId, action) => {
    // Sidebar uses FollowRequest ID, need to find the matching notification
    // Try through the notification list first
    const matchingNotif = items.find(
      (n) => n.type === "FOLLOW_REQUEST" && n.actorId?._id?.toString() === reqId
    );
    if (matchingNotif) {
      await respondFollowRequestFromNotif(matchingNotif._id, action);
    } else {
      // Fall back to profile API's respondFollowRequest using the follow-request doc id
      const { respondFollowRequest } = await import("../users/profile.api");
      await respondFollowRequest(reqId, action);
    }
    await loadSidebar();
    await loadNotifications(activeTab);
    await loadUnreadCount();
  };

  const handleLoadMore = () => {
    if (!loadingMore && hasMore && nextCursor) {
      loadNotifications(activeTab, nextCursor, true);
    }
  };

  const unreadInTab = items.filter((n) => !n.isRead).length;

  return (
    <div className="min-h-screen bg-[#fbf9f5]">
      <div className="max-w-5xl mx-auto px-4 py-6 flex gap-6">
        {/* ── Main column ─────────────────────────────────────────────────────── */}
        <div className="flex-1 min-w-0">
          {/* Header */}
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2">
              <Bell className="w-5 h-5 text-[#18181b]" />
              <h1 className="text-xl font-bold text-[#18181b]">Notifications</h1>
              {unreadCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 bg-[#1863dc] text-white text-xs font-bold rounded-full">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => loadNotifications(activeTab)}
                className="p-2 rounded-full hover:bg-[#f0ece6] transition-colors"
                title="Refresh"
              >
                <RefreshCw className="w-4 h-4 text-[#71717a]" />
              </button>
              <button
                onClick={() => setShowPrefs((v) => !v)}
                className="p-2 rounded-full hover:bg-[#f0ece6] transition-colors"
                title="Notification preferences"
              >
                <Settings className="w-4 h-4 text-[#71717a]" />
              </button>
              {unreadInTab > 0 && (
                <button
                  onClick={handleMarkAllRead}
                  className="text-xs font-semibold text-[#1863dc] hover:underline px-2 py-1"
                >
                  Mark all read
                </button>
              )}
              {items.length > 0 && (
                <button
                  onClick={handleClearAll}
                  className="text-xs font-semibold text-[#71717a] hover:text-rose-500 px-2 py-1"
                >
                  Clear all
                </button>
              )}
            </div>
          </div>

          {/* Prefs panel */}
          {showPrefs && (
            <div className="mb-5">
              <PrefsPanel onClose={() => setShowPrefs(false)} />
            </div>
          )}

          {/* Tabs */}
          <div className="flex gap-1 mb-4 bg-[#f0ece6] rounded-xl p-1 overflow-x-auto">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-shrink-0 px-4 py-1.5 rounded-lg text-sm font-semibold transition-all ${
                  activeTab === tab.id
                    ? "bg-white text-[#18181b] shadow-sm"
                    : "text-[#71717a] hover:text-[#18181b]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Notification list */}
          <div className="bg-white rounded-2xl border border-[#e8e2d9] divide-y divide-[#f5f1eb] overflow-hidden">
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => <NotifSkeleton key={i} />)
            ) : items.length === 0 ? (
              <div className="py-16 text-center">
                <Bell className="w-10 h-10 text-[#d4cfc8] mx-auto mb-3" />
                <p className="text-sm font-semibold text-[#71717a]">No notifications yet</p>
                <p className="text-xs text-[#a1a1aa] mt-1">
                  {activeTab === "all"
                    ? "When someone follows, likes, or comments, you'll see it here."
                    : `No ${activeTab} notifications yet.`}
                </p>
              </div>
            ) : (
              items.map((notif) => (
                <NotificationItem
                  key={notif._id}
                  notif={notif}
                  onRead={handleRead}
                  onDelete={(id) => setDeleteModal({ open: true, id })}
                  onFollowAction={handleFollowAction}
                />
              ))
            )}

            {/* Load more */}
            {hasMore && (
              <div className="px-4 py-3 text-center">
                <button
                  onClick={handleLoadMore}
                  disabled={loadingMore}
                  className="text-sm font-semibold text-[#1863dc] hover:underline disabled:opacity-60"
                >
                  {loadingMore ? (
                    <Loader2 className="w-4 h-4 animate-spin inline mr-1" />
                  ) : null}
                  Load older notifications
                </button>
              </div>
            )}
          </div>
        </div>

        {/* ── Right sidebar ───────────────────────────────────────────────────── */}
        <aside className="w-72 flex-shrink-0 hidden lg:block space-y-4">
          {/* Follow Requests widget */}
          {sidebarData.followRequests.length > 0 && (
            <div className="bg-white rounded-2xl border border-[#e8e2d9] overflow-hidden">
              <div className="flex items-center justify-between px-3 py-2.5 border-b border-[#f5f1eb]">
                <span className="text-sm font-semibold text-[#18181b]">Follow Requests</span>
                <span className="text-xs text-[#71717a] bg-[#f0ece6] px-2 py-0.5 rounded-full">
                  {sidebarData.followRequests.length}
                </span>
              </div>
              <div className="divide-y divide-[#f5f1eb]">
                {sidebarData.followRequests.map((req) => (
                  <FollowRequestCard
                    key={req.id}
                    req={req}
                    onAction={handleSidebarFollowAction}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Suggested Accounts widget */}
          {sidebarData.suggestedAccounts.length > 0 && (
            <div className="bg-white rounded-2xl border border-[#e8e2d9] overflow-hidden">
              <div className="flex items-center justify-between px-3 py-2.5 border-b border-[#f5f1eb]">
                <span className="text-sm font-semibold text-[#18181b]">Suggested for you</span>
                <Link to="/explore" className="text-xs text-[#1863dc] hover:underline font-semibold flex items-center gap-0.5">
                  See all <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
              <div className="divide-y divide-[#f5f1eb]">
                {sidebarData.suggestedAccounts.slice(0, 5).map((user) => (
                  <SuggestedCard key={user.id} user={user} />
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Delete confirmation modal */}
      <DeleteNotificationModal
        isOpen={deleteModal.open}
        onConfirm={() => handleDelete(deleteModal.id)}
        onClose={() => setDeleteModal({ open: false, id: null })}
      />
    </div>
  );
}
