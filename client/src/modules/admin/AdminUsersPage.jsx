import { useState, useEffect, useCallback, useRef } from 'react';
import { Search, ChevronLeft, ChevronRight, Eye, Ban, RotateCcw, Trash2, X, ChevronDown } from 'lucide-react';
import { fetchUsers, suspendUser, restoreUser, deleteUser } from './admin.api';

const ROLE_COLORS = {
  SuperAdmin: 'bg-purple-100 text-purple-700',
  Admin: 'bg-blue-100 text-blue-700',
  Moderator: 'bg-orange-100 text-orange-700',
  Support: 'bg-green-100 text-green-700',
  AnalyticsViewer: 'bg-gray-100 text-gray-600',
};

const STATUS_COLORS = {
  active: 'bg-green-100 text-green-700',
  suspended: 'bg-orange-100 text-orange-700',
  deleted: 'bg-red-100 text-red-700',
};

function RoleBadge({ role }) {
  return (
    <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium ${ROLE_COLORS[role] || 'bg-gray-100 text-gray-500'}`}>
      {role || 'User'}
    </span>
  );
}

function StatusBadge({ status }) {
  return (
    <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium capitalize ${STATUS_COLORS[status] || 'bg-gray-100 text-gray-500'}`}>
      {status || 'active'}
    </span>
  );
}

function Toast({ message, type, onDismiss }) {
  useEffect(() => {
    const t = setTimeout(onDismiss, 3500);
    return () => clearTimeout(t);
  }, [onDismiss]);
  return (
    <div className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 ${
      type === 'error' ? 'bg-red-600 text-white' : 'bg-[#1c1c1e] text-white'
    }`}>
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
          <button onClick={onCancel} className="px-4 py-2 rounded-xl text-sm font-medium text-[#3f3f46] hover:bg-[#f2efe8] border border-[#ece8de]">
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className="px-4 py-2 rounded-xl text-sm font-medium bg-[#da5c40] text-white hover:bg-[#c24e35] disabled:opacity-60"
          >
            {loading ? 'Working…' : 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}

function SuspendModal({ user, onConfirm, onCancel, loading }) {
  const [reason, setReason] = useState('');
  const [duration, setDuration] = useState('');
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl border border-[#ece8de] p-6 w-full max-w-sm space-y-4 shadow-xl">
        <h3 className="font-bold text-[#1c1c1e]">Suspend {user?.username}</h3>
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-[#3f3f46] mb-1">Reason</label>
            <textarea
              value={reason}
              onChange={e => setReason(e.target.value)}
              rows={3}
              placeholder="Provide a reason for suspension…"
              className="w-full border border-[#ece8de] rounded-xl px-3 py-2 text-sm text-[#1c1c1e] focus:outline-none focus:border-[#da5c40] resize-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#3f3f46] mb-1">Duration (days, blank = permanent)</label>
            <input
              type="number"
              value={duration}
              onChange={e => setDuration(e.target.value)}
              placeholder="e.g. 7"
              min="1"
              className="w-full border border-[#ece8de] rounded-xl px-3 py-2 text-sm text-[#1c1c1e] focus:outline-none focus:border-[#da5c40]"
            />
          </div>
        </div>
        <div className="flex gap-2 justify-end">
          <button onClick={onCancel} className="px-4 py-2 rounded-xl text-sm font-medium text-[#3f3f46] hover:bg-[#f2efe8] border border-[#ece8de]">
            Cancel
          </button>
          <button
            onClick={() => onConfirm(reason, duration ? parseInt(duration) : undefined)}
            disabled={loading || !reason.trim()}
            className="px-4 py-2 rounded-xl text-sm font-medium bg-orange-500 text-white hover:bg-orange-600 disabled:opacity-60"
          >
            {loading ? 'Suspending…' : 'Suspend'}
          </button>
        </div>
      </div>
    </div>
  );
}

function SkeletonRow() {
  return (
    <tr className="animate-pulse">
      {Array.from({ length: 7 }).map((_, i) => (
        <td key={i} className="px-4 py-3">
          <div className="h-4 bg-[#edeae3] rounded w-full" />
        </td>
      ))}
    </tr>
  );
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [toast, setToast] = useState(null);
  const [confirmModal, setConfirmModal] = useState(null);
  const [suspendModal, setSuspendModal] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const debounceRef = useRef(null);

  const showToast = (message, type = 'success') => setToast({ message, type });

  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 400);
    return () => clearTimeout(debounceRef.current);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchUsers({ search: debouncedSearch, status: statusFilter === 'all' ? undefined : statusFilter, page, limit: 20 });
      setUsers(data.users || data.data || []);
      setTotalPages(data.totalPages || data.pages || 1);
    } catch (e) {
      showToast(e?.response?.data?.message || 'Failed to load users', 'error');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, page]);

  useEffect(() => { load(); }, [load]);

  const handleSuspend = async (userId, reason, duration) => {
    setActionLoading(true);
    try {
      await suspendUser(userId, reason, duration);
      showToast('User suspended');
      setSuspendModal(null);
      load();
    } catch (e) {
      showToast(e?.response?.data?.message || 'Failed to suspend user', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRestore = async (userId) => {
    setActionLoading(true);
    try {
      await restoreUser(userId);
      showToast('User restored');
      setConfirmModal(null);
      load();
    } catch (e) {
      showToast(e?.response?.data?.message || 'Failed to restore user', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = async (userId) => {
    setActionLoading(true);
    try {
      await deleteUser(userId);
      showToast('User deleted');
      setConfirmModal(null);
      load();
    } catch (e) {
      showToast(e?.response?.data?.message || 'Failed to delete user', 'error');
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
      {suspendModal && (
        <SuspendModal
          user={suspendModal.user}
          onConfirm={(reason, duration) => handleSuspend(suspendModal.user._id || suspendModal.user.id, reason, duration)}
          onCancel={() => setSuspendModal(null)}
          loading={actionLoading}
        />
      )}

      <div>
        <h2 className="text-xl font-bold text-[#1c1c1e]">Users</h2>
        <p className="text-sm text-[#71717a]">Manage platform accounts</p>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#71717a]" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search users…"
            className="w-full pl-9 pr-4 py-2.5 border border-[#ece8de] rounded-xl text-sm text-[#1c1c1e] bg-white focus:outline-none focus:border-[#da5c40]"
          />
        </div>
        <div className="relative">
          <select
            value={statusFilter}
            onChange={e => { setStatusFilter(e.target.value); setPage(1); }}
            className="appearance-none pl-3 pr-8 py-2.5 border border-[#ece8de] rounded-xl text-sm text-[#1c1c1e] bg-white focus:outline-none focus:border-[#da5c40] cursor-pointer"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="deleted">Deleted</option>
          </select>
          <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-[#71717a] pointer-events-none" />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-[#ece8de] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#ece8de] bg-[#faf9f5]">
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">User</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Username</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Email</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Role</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Status</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Joined</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f2efe8]">
              {loading
                ? Array.from({ length: 8 }).map((_, i) => <SkeletonRow key={i} />)
                : users.length === 0
                  ? (
                    <tr>
                      <td colSpan={7} className="text-center py-12 text-[#71717a] text-sm">No users found</td>
                    </tr>
                  )
                  : users.map(u => {
                    const uid = u._id || u.id;
                    const status = u.isSuspended ? 'suspended' : u.isDeleted ? 'deleted' : 'active';
                    const role = u.adminRoles?.[0] || u.role || 'User';
                    return (
                      <tr key={uid} className="hover:bg-[#faf9f5]">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            {u.avatar ? (
                              <img src={u.avatar} alt={u.username} className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-[#edeae3] flex items-center justify-center text-xs font-bold text-[#3f3f46] flex-shrink-0">
                                {(u.displayName || u.username || '?')[0].toUpperCase()}
                              </div>
                            )}
                            <span className="font-medium text-[#1c1c1e] truncate max-w-[120px]">{u.displayName || u.username}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[#3f3f46]">@{u.username}</td>
                        <td className="px-4 py-3 text-[#3f3f46] max-w-[160px] truncate">{u.email}</td>
                        <td className="px-4 py-3"><RoleBadge role={role} /></td>
                        <td className="px-4 py-3"><StatusBadge status={status} /></td>
                        <td className="px-4 py-3 text-[#71717a]">
                          {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            <a
                              href={`/u/${u.username}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-lg hover:bg-[#edeae3] text-[#71717a] hover:text-[#1c1c1e]"
                              title="View profile"
                            >
                              <Eye className="w-4 h-4" />
                            </a>
                            {status === 'active' && (
                              <button
                                onClick={() => setSuspendModal({ user: u })}
                                className="p-1.5 rounded-lg hover:bg-orange-50 text-[#71717a] hover:text-orange-600"
                                title="Suspend"
                              >
                                <Ban className="w-4 h-4" />
                              </button>
                            )}
                            {status === 'suspended' && (
                              <button
                                onClick={() => setConfirmModal({
                                  title: 'Restore user',
                                  message: `Restore account for @${u.username}?`,
                                  onConfirm: () => handleRestore(uid),
                                })}
                                className="p-1.5 rounded-lg hover:bg-green-50 text-[#71717a] hover:text-green-600"
                                title="Restore"
                              >
                                <RotateCcw className="w-4 h-4" />
                              </button>
                            )}
                            {status !== 'deleted' && (
                              <button
                                onClick={() => setConfirmModal({
                                  title: 'Delete user',
                                  message: `Permanently delete @${u.username}? This cannot be undone.`,
                                  onConfirm: () => handleDelete(uid),
                                })}
                                className="p-1.5 rounded-lg hover:bg-red-50 text-[#71717a] hover:text-[#da5c40]"
                                title="Delete"
                              >
                                <Trash2 className="w-4 h-4" />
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

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="border-t border-[#ece8de] px-4 py-3 flex items-center justify-between">
            <span className="text-sm text-[#71717a]">Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                className="p-2 rounded-xl border border-[#ece8de] text-[#3f3f46] hover:bg-[#f2efe8] disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="p-2 rounded-xl border border-[#ece8de] text-[#3f3f46] hover:bg-[#f2efe8] disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
