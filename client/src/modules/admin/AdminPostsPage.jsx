import { useState, useEffect, useCallback, useRef } from 'react';
import { Search, ChevronLeft, ChevronRight, ChevronDown, Trash2, RotateCcw, Image, X } from 'lucide-react';
import { fetchPosts, deletePost, restorePost } from './admin.api';

function Toast({ message, type, onDismiss }) {
  useEffect(() => { const t = setTimeout(onDismiss, 3500); return () => clearTimeout(t); }, [onDismiss]);
  return (
    <div className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 ${type === 'error' ? 'bg-red-600 text-white' : 'bg-[#1c1c1e] text-white'}`}>
      {message}
      <button onClick={onDismiss}><X className="w-4 h-4" /></button>
    </div>
  );
}

function ConfirmModal({ title, message, onConfirm, onCancel, loading }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl border border-[#ece8de] p-6 w-full max-w-sm space-y-4 shadow-xl">
        <h3 className="font-bold text-[#1c1c1e]">{title}</h3>
        <p className="text-sm text-[#71717a]">{message}</p>
        <div className="flex gap-2 justify-end">
          <button onClick={onCancel} className="px-4 py-2 rounded-xl text-sm font-medium text-[#3f3f46] hover:bg-[#f2efe8] border border-[#ece8de]">Cancel</button>
          <button onClick={onConfirm} disabled={loading} className="px-4 py-2 rounded-xl text-sm font-medium bg-[#da5c40] text-white hover:bg-[#c24e35] disabled:opacity-60">
            {loading ? 'Working…' : 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}

function SkeletonRow() {
  return (
    <tr className="animate-pulse">
      {Array.from({ length: 6 }).map((_, i) => (
        <td key={i} className="px-4 py-3"><div className="h-4 bg-[#edeae3] rounded" /></td>
      ))}
    </tr>
  );
}

export default function AdminPostsPage() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [toast, setToast] = useState(null);
  const [confirmModal, setConfirmModal] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const debounceRef = useRef(null);

  const showToast = (message, type = 'success') => setToast({ message, type });

  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 400);
    return () => clearTimeout(debounceRef.current);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchPosts({ search: debouncedSearch, status: statusFilter === 'all' ? undefined : statusFilter, page, limit: 20 });
      setPosts(data.posts || data.data || []);
      setTotalPages(data.totalPages || data.pages || 1);
    } catch (e) {
      showToast(e?.response?.data?.message || 'Failed to load posts', 'error');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, page]);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async (postId) => {
    setActionLoading(true);
    try {
      await deletePost(postId);
      showToast('Post deleted');
      setConfirmModal(null);
      load();
    } catch (e) {
      showToast(e?.response?.data?.message || 'Failed to delete post', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRestore = async (postId) => {
    setActionLoading(true);
    try {
      await restorePost(postId);
      showToast('Post restored');
      setConfirmModal(null);
      load();
    } catch (e) {
      showToast(e?.response?.data?.message || 'Failed to restore post', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {toast && <Toast message={toast.message} type={toast.type} onDismiss={() => setToast(null)} />}
      {confirmModal && (
        <ConfirmModal
          title={confirmModal.title}
          message={confirmModal.message}
          onConfirm={confirmModal.onConfirm}
          onCancel={() => setConfirmModal(null)}
          loading={actionLoading}
        />
      )}

      <div>
        <h2 className="text-xl font-bold text-[#1c1c1e]">Posts</h2>
        <p className="text-sm text-[#71717a]">Moderate platform content</p>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#71717a]" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search posts…"
            className="w-full pl-9 pr-4 py-2.5 border border-[#ece8de] rounded-xl text-sm text-[#1c1c1e] bg-white focus:outline-none focus:border-[#da5c40]"
          />
        </div>
        <div className="relative">
          <select
            value={statusFilter}
            onChange={e => { setStatusFilter(e.target.value); setPage(1); }}
            className="appearance-none pl-3 pr-8 py-2.5 border border-[#ece8de] rounded-xl text-sm bg-white focus:outline-none focus:border-[#da5c40] cursor-pointer text-[#1c1c1e]"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="deleted">Deleted</option>
          </select>
          <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-[#71717a] pointer-events-none" />
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#ece8de] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#ece8de] bg-[#faf9f5]">
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Author</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Content</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Media</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Date</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Status</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f2efe8]">
              {loading
                ? Array.from({ length: 8 }).map((_, i) => <SkeletonRow key={i} />)
                : posts.length === 0
                  ? <tr><td colSpan={6} className="text-center py-12 text-[#71717a] text-sm">No posts found</td></tr>
                  : posts.map(p => {
                    const pid = p._id || p.id;
                    const isDeleted = p.isDeleted || p.status === 'deleted';
                    const author = p.author || p.user || {};
                    const hasMedia = (p.media?.length > 0) || (p.images?.length > 0) || p.image;
                    return (
                      <tr key={pid} className="hover:bg-[#faf9f5]">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            {author.avatar ? (
                              <img src={author.avatar} alt={author.username} className="w-7 h-7 rounded-full object-cover flex-shrink-0" />
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-[#edeae3] flex items-center justify-center text-xs font-bold text-[#3f3f46] flex-shrink-0">
                                {(author.displayName || author.username || '?')[0]?.toUpperCase()}
                              </div>
                            )}
                            <span className="font-medium text-[#1c1c1e] truncate max-w-[80px]">{author.username || '—'}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[#3f3f46] max-w-[200px]">
                          <span className="line-clamp-2">{(p.content || p.text || '').slice(0, 100) || <span className="italic text-[#71717a]">No text</span>}</span>
                        </td>
                        <td className="px-4 py-3">
                          {hasMedia ? <span className="flex items-center gap-1 text-[#71717a]"><Image className="w-4 h-4" /> Yes</span> : <span className="text-[#71717a]">—</span>}
                        </td>
                        <td className="px-4 py-3 text-[#71717a]">{p.createdAt ? new Date(p.createdAt).toLocaleDateString() : '—'}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium ${isDeleted ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>
                            {isDeleted ? 'Deleted' : 'Active'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex gap-1">
                            {!isDeleted && (
                              <button
                                onClick={() => setConfirmModal({
                                  title: 'Delete post',
                                  message: 'Are you sure you want to delete this post?',
                                  onConfirm: () => handleDelete(pid),
                                })}
                                className="p-1.5 rounded-lg hover:bg-red-50 text-[#71717a] hover:text-[#da5c40]"
                                title="Delete"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                            {isDeleted && (
                              <button
                                onClick={() => setConfirmModal({
                                  title: 'Restore post',
                                  message: 'Restore this deleted post?',
                                  onConfirm: () => handleRestore(pid),
                                })}
                                className="p-1.5 rounded-lg hover:bg-green-50 text-[#71717a] hover:text-green-600"
                                title="Restore"
                              >
                                <RotateCcw className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
              }
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="border-t border-[#ece8de] px-4 py-3 flex items-center justify-between">
            <span className="text-sm text-[#71717a]">Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="p-2 rounded-xl border border-[#ece8de] text-[#3f3f46] hover:bg-[#f2efe8] disabled:opacity-40">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="p-2 rounded-xl border border-[#ece8de] text-[#3f3f46] hover:bg-[#f2efe8] disabled:opacity-40">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
