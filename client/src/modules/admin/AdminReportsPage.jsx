import { useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight, ChevronDown, X } from 'lucide-react';
import { fetchReports, updateReport } from './admin.api';

const STATUS_COLORS = {
  pending: 'bg-orange-100 text-orange-700',
  open: 'bg-orange-100 text-orange-700',
  'under review': 'bg-blue-100 text-blue-700',
  reviewed: 'bg-blue-100 text-blue-700',
  resolved: 'bg-green-100 text-green-700',
  dismissed: 'bg-gray-100 text-gray-500',
};

function StatusBadge({ status }) {
  return (
    <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium capitalize ${STATUS_COLORS[status?.toLowerCase()] || 'bg-gray-100 text-gray-500'}`}>
      {status || 'pending'}
    </span>
  );
}

function Toast({ message, type, onDismiss }) {
  useEffect(() => { const t = setTimeout(onDismiss, 3500); return () => clearTimeout(t); }, [onDismiss]);
  return (
    <div className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 ${type === 'error' ? 'bg-red-600 text-white' : 'bg-[#1c1c1e] text-white'}`}>
      {message}
      <button onClick={onDismiss}><X className="w-4 h-4" /></button>
    </div>
  );
}

function ReportDetailModal({ report, onClose, onAction, loading }) {
  if (!report) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl border border-[#ece8de] p-6 w-full max-w-lg space-y-4 shadow-xl max-h-[80vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-[#1c1c1e]">Report Detail</h3>
          <button onClick={onClose} className="p-1 hover:bg-[#f2efe8] rounded-lg"><X className="w-5 h-5 text-[#71717a]" /></button>
        </div>
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="text-xs text-[#71717a] block">Reporter</span>
              <span className="font-medium text-[#1c1c1e]">
                {report.reporter?.username || report.reporterId || '—'}
              </span>
            </div>
            <div>
              <span className="text-xs text-[#71717a] block">Target Type</span>
              <span className="font-medium text-[#1c1c1e] capitalize">{report.targetType || report.type || '—'}</span>
            </div>
            <div>
              <span className="text-xs text-[#71717a] block">Status</span>
              <StatusBadge status={report.status} />
            </div>
            <div>
              <span className="text-xs text-[#71717a] block">Date</span>
              <span className="text-[#3f3f46]">{report.createdAt ? new Date(report.createdAt).toLocaleString() : '—'}</span>
            </div>
          </div>
          <div>
            <span className="text-xs text-[#71717a] block">Reason</span>
            <p className="text-[#1c1c1e] mt-1 p-3 bg-[#faf9f5] rounded-xl border border-[#ece8de]">{report.reason || '—'}</p>
          </div>
          {report.description && (
            <div>
              <span className="text-xs text-[#71717a] block">Description</span>
              <p className="text-[#1c1c1e] mt-1 p-3 bg-[#faf9f5] rounded-xl border border-[#ece8de]">{report.description}</p>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2 pt-2 border-t border-[#ece8de]">
          <button onClick={() => onAction(report._id || report.id, 'reviewed')} disabled={loading} className="px-3 py-2 rounded-xl text-xs font-medium bg-blue-100 text-blue-700 hover:bg-blue-200 disabled:opacity-60">
            Mark Under Review
          </button>
          <button onClick={() => onAction(report._id || report.id, 'resolved')} disabled={loading} className="px-3 py-2 rounded-xl text-xs font-medium bg-green-100 text-green-700 hover:bg-green-200 disabled:opacity-60">
            Resolve
          </button>
          <button onClick={() => onAction(report._id || report.id, 'dismissed')} disabled={loading} className="px-3 py-2 rounded-xl text-xs font-medium bg-gray-100 text-gray-600 hover:bg-gray-200 disabled:opacity-60">
            Dismiss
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

export default function AdminReportsPage() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selected, setSelected] = useState(null);
  const [toast, setToast] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  const showToast = (message, type = 'success') => setToast({ message, type });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchReports({
        status: statusFilter === 'all' ? undefined : statusFilter,
        type: typeFilter === 'all' ? undefined : typeFilter,
        page,
        limit: 20,
      });
      setReports(data.reports || data.data || []);
      setTotalPages(data.totalPages || data.pages || 1);
    } catch (e) {
      showToast(e?.response?.data?.message || 'Failed to load reports', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter, page]);

  useEffect(() => { load(); }, [load]);

  const handleAction = async (reportId, status) => {
    setActionLoading(true);
    try {
      await updateReport(reportId, { status });
      showToast(`Report marked as ${status}`);
      setSelected(null);
      load();
    } catch (e) {
      showToast(e?.response?.data?.message || 'Action failed', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {toast && <Toast message={toast.message} type={toast.type} onDismiss={() => setToast(null)} />}
      {selected && (
        <ReportDetailModal
          report={selected}
          onClose={() => setSelected(null)}
          onAction={handleAction}
          loading={actionLoading}
        />
      )}

      <div>
        <h2 className="text-xl font-bold text-[#1c1c1e]">Reports</h2>
        <p className="text-sm text-[#71717a]">Review and manage user-submitted reports</p>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative">
          <select
            value={statusFilter}
            onChange={e => { setStatusFilter(e.target.value); setPage(1); }}
            className="appearance-none pl-3 pr-8 py-2.5 border border-[#ece8de] rounded-xl text-sm bg-white focus:outline-none focus:border-[#da5c40] cursor-pointer text-[#1c1c1e]"
          >
            <option value="all">All Status</option>
            <option value="pending">Pending</option>
            <option value="reviewed">Under Review</option>
            <option value="resolved">Resolved</option>
            <option value="dismissed">Dismissed</option>
          </select>
          <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-[#71717a] pointer-events-none" />
        </div>
        <div className="relative">
          <select
            value={typeFilter}
            onChange={e => { setTypeFilter(e.target.value); setPage(1); }}
            className="appearance-none pl-3 pr-8 py-2.5 border border-[#ece8de] rounded-xl text-sm bg-white focus:outline-none focus:border-[#da5c40] cursor-pointer text-[#1c1c1e]"
          >
            <option value="all">All Types</option>
            <option value="user">User</option>
            <option value="post">Post</option>
            <option value="comment">Comment</option>
          </select>
          <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-[#71717a] pointer-events-none" />
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#ece8de] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#ece8de] bg-[#faf9f5]">
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Reporter</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Type</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Reason</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Status</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Date</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f2efe8]">
              {loading
                ? Array.from({ length: 8 }).map((_, i) => <SkeletonRow key={i} />)
                : reports.length === 0
                  ? <tr><td colSpan={6} className="text-center py-12 text-[#71717a] text-sm">No reports found</td></tr>
                  : reports.map(r => {
                    const rid = r._id || r.id;
                    return (
                      <tr key={rid} className="hover:bg-[#faf9f5] cursor-pointer" onClick={() => setSelected(r)}>
                        <td className="px-4 py-3 text-[#3f3f46]">
                          {r.reporter?.username || r.reporterId || '—'}
                        </td>
                        <td className="px-4 py-3 capitalize text-[#3f3f46]">{r.targetType || r.type || '—'}</td>
                        <td className="px-4 py-3 text-[#3f3f46] max-w-[200px] truncate">{r.reason || '—'}</td>
                        <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                        <td className="px-4 py-3 text-[#71717a]">
                          {r.createdAt ? new Date(r.createdAt).toLocaleDateString() : '—'}
                        </td>
                        <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                          <div className="flex gap-1">
                            <button
                              onClick={() => handleAction(rid, 'reviewed')}
                              disabled={actionLoading}
                              className="px-2 py-1 rounded-lg text-xs bg-blue-50 text-blue-600 hover:bg-blue-100 disabled:opacity-50"
                            >
                              Review
                            </button>
                            <button
                              onClick={() => handleAction(rid, 'resolved')}
                              disabled={actionLoading}
                              className="px-2 py-1 rounded-lg text-xs bg-green-50 text-green-600 hover:bg-green-100 disabled:opacity-50"
                            >
                              Resolve
                            </button>
                            <button
                              onClick={() => handleAction(rid, 'dismissed')}
                              disabled={actionLoading}
                              className="px-2 py-1 rounded-lg text-xs bg-gray-100 text-gray-600 hover:bg-gray-200 disabled:opacity-50"
                            >
                              Dismiss
                            </button>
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
