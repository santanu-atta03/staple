import { useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight, ChevronDown, Calendar } from 'lucide-react';
import { fetchAuditLogs } from './admin.api';

function SkeletonRow() {
  return (
    <tr className="animate-pulse">
      {Array.from({ length: 4 }).map((_, i) => (
        <td key={i} className="px-4 py-3"><div className="h-4 bg-[#edeae3] rounded" /></td>
      ))}
    </tr>
  );
}

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [actionFilter, setActionFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAuditLogs({
        action: actionFilter || undefined,
        from: dateFrom || undefined,
        to: dateTo || undefined,
        page,
        limit: 25,
      });
      setLogs(data.logs || data.data || []);
      setTotalPages(data.totalPages || data.pages || 1);
    } catch (e) {
      setError(e?.response?.data?.message || 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  }, [actionFilter, dateFrom, dateTo, page]);

  useEffect(() => { load(); }, [load]);

  const commonActions = ['login', 'suspend_user', 'restore_user', 'delete_user', 'delete_post', 'restore_post', 'update_settings', 'update_report'];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-[#1c1c1e]">Audit Logs</h2>
        <p className="text-sm text-[#71717a]">Track admin actions across the platform</p>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative">
          <select
            value={actionFilter}
            onChange={e => { setActionFilter(e.target.value); setPage(1); }}
            className="appearance-none pl-3 pr-8 py-2.5 border border-[#ece8de] rounded-xl text-sm bg-white focus:outline-none focus:border-[#da5c40] cursor-pointer text-[#1c1c1e]"
          >
            <option value="">All Actions</option>
            {commonActions.map(a => (
              <option key={a} value={a}>{a.replace(/_/g, ' ')}</option>
            ))}
          </select>
          <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-[#71717a] pointer-events-none" />
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#71717a]" />
            <input
              type="date"
              value={dateFrom}
              onChange={e => { setDateFrom(e.target.value); setPage(1); }}
              className="pl-9 pr-3 py-2.5 border border-[#ece8de] rounded-xl text-sm bg-white focus:outline-none focus:border-[#da5c40] text-[#1c1c1e]"
            />
          </div>
          <span className="text-[#71717a] text-sm">to</span>
          <input
            type="date"
            value={dateTo}
            onChange={e => { setDateTo(e.target.value); setPage(1); }}
            className="px-3 py-2.5 border border-[#ece8de] rounded-xl text-sm bg-white focus:outline-none focus:border-[#da5c40] text-[#1c1c1e]"
          />
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-sm text-red-600">{error}</div>
      )}

      <div className="bg-white rounded-2xl border border-[#ece8de] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#ece8de] bg-[#faf9f5]">
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Admin</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Action</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Target</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#71717a] uppercase tracking-wide">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f2efe8]">
              {loading
                ? Array.from({ length: 10 }).map((_, i) => <SkeletonRow key={i} />)
                : logs.length === 0
                  ? <tr><td colSpan={4} className="text-center py-12 text-[#71717a] text-sm">No audit logs found</td></tr>
                  : logs.map((log, i) => {
                    const admin = log.admin || log.adminUser || {};
                    const targetId = log.targetId || log.target || '';
                    return (
                      <tr key={log._id || log.id || i} className="hover:bg-[#faf9f5]">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            {admin.avatar ? (
                              <img src={admin.avatar} alt={admin.username} className="w-7 h-7 rounded-full object-cover flex-shrink-0" />
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-[#edeae3] flex items-center justify-center text-xs font-bold text-[#3f3f46] flex-shrink-0">
                                {(admin.username || 'A')[0].toUpperCase()}
                              </div>
                            )}
                            <span className="text-[#1c1c1e] font-medium">@{admin.username || log.adminId || '—'}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-block text-xs px-2 py-1 rounded-lg bg-[#f5f3ee] text-[#3f3f46] font-mono">
                            {log.action || '—'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[#71717a] font-mono text-xs">
                          {targetId ? `${String(targetId).slice(0, 8)}…` : '—'}
                        </td>
                        <td className="px-4 py-3 text-[#71717a]">
                          {log.createdAt ? new Date(log.createdAt).toLocaleString() : '—'}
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
