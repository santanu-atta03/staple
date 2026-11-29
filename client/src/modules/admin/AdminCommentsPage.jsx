import { useState, useEffect, useCallback, useRef } from 'react';
import { Search, ChevronLeft, ChevronRight, ChevronDown, Trash2, RotateCcw, X, ExternalLink } from 'lucide-react';
import { fetchComments, deleteComment } from './admin.api';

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
      {Array.from({ length: 5 }).map((_, i) => (
        <td key={i} className="px-4 py-3"><div className="h-4 bg-[#edeae3] rounded" /></td>
      ))}
    </tr>
  );
}

export default function AdminCommentsPage() {
  const [comments, setComments] = useState([]);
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
      const data = await fetchComments({ search: debouncedSearch, status: statusFilter === 'all' ? undefined : statusFilter, page, limit: 25 });
      setComments(data.comments || data.data || []);
      setTotalPages(data.totalPages || data.pages || 1);
    } catch (e) {
      showToast(e?.response?.data?.message || 'Failed to load comments', 'error');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, page]);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async (commentId) => {
    setActionLoading(true);
    try {
      await deleteComment(commentId);
      showToast('Comment deleted');
      setConfirmModal(null);
      load();
    } catch (e) {
      showToast(e?.response?.data?.message || 'Failed to delete comment', 'error');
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
        <h2 className="text-xl font-bold text-[#1c1c1e]">Comments</h2>
        <p className="text-sm text-[#71717a]">Moderate user comments</p>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#71717a]" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search comments…"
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
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Comment</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Post</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Date</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f2efe8]">
              {loading
                ? Array.from({ length: 10 }).map((_, i) => <SkeletonRow key={i} />)
                : comments.length === 0
                  ? <tr><td colSpan={5} className="text-center py-12 text-[#71717a] text-sm">No comments found</td></tr>
                  : comments.map(c => {
                    const cid = c._id || c.id;
                    const isDeleted = c.isDeleted || c.status === 'deleted';
                    const author = c.author || c.user || {};
                    const postId = c.postId || c.post?._id || c.post?.id;
                    return (
                      <tr key={cid} className="hover:bg-[#faf9f5]">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            {author.avatar ? (
                              <img src={author.avatar} alt={author.username} className="w-7 h-7 rounded-full object-cover flex-shrink-0" />
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-[#edeae3] flex items-center justify-center text-xs font-bold text-[#3f3f46] flex-shrink-0">
                                {(author.username || '?')[0].toUpperCase()}
                              </div>
                            )}
                            <span className="font-medium text-[#1c1c1e] truncate max-w-[80px]">@{author.username || '—'}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[#3f3f46] max-w-[220px]">
                          <span className={`line-clamp-2 ${isDeleted ? 'line-through text-[#71717a]' : ''}`}>
                            {(c.text || c.content || '').slice(0, 120) || <span className="italic text-[#71717a]">Empty</span>}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {postId ? (
                            <a
                              href={`/post/${postId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1 text-[#da5c40] hover:underline text-xs"
                            >
                              View <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-3 text-[#71717a]">
                          {c.createdAt ? new Date(c.createdAt).toLocaleDateString() : '—'}
                        </td>
                        <td className="px-4 py-3">
                          {!isDeleted && (
                            <button
                              onClick={() => setConfirmModal({
                                title: 'Delete comment',
                                message: 'Are you sure you want to delete this comment?',
                                onConfirm: () => handleDelete(cid),
                              })}
                              className="p-1.5 rounded-lg hover:bg-red-50 text-[#71717a] hover:text-[#da5c40]"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                          {isDeleted && (
                            <span className="text-xs text-[#71717a] italic">Deleted</span>
                          )}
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
