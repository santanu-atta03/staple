import { useState, useEffect, useCallback } from 'react';
import { Users, UserPlus, UserX, FileText, Camera, MessageSquare, Flag, AlertTriangle, RefreshCw } from 'lucide-react';
import { fetchOverview, fetchAnalytics } from './admin.api';

const RANGES = [
  { label: 'Today', value: '1' },
  { label: '7 Days', value: '7' },
  { label: '30 Days', value: '30' },
  { label: '90 Days', value: '90' },
];

function StatCard({ icon: Icon, label, value, accent }) {
  return (
    <div className="bg-white rounded-2xl border border-[#ece8de] p-5 flex items-start gap-4">
      <div className={`p-2 rounded-xl ${accent ? 'bg-red-50' : 'bg-[#f5f3ee]'}`}>
        <Icon className={`w-5 h-5 ${accent ? 'text-[#da5c40]' : 'text-[#3f3f46]'}`} />
      </div>
      <div>
        <p className="text-sm text-[#71717a]">{label}</p>
        <p className={`text-2xl font-bold ${accent ? 'text-[#da5c40]' : 'text-[#1c1c1e]'}`}>{value ?? '—'}</p>
      </div>
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="bg-white rounded-2xl border border-[#ece8de] p-5 flex items-start gap-4 animate-pulse">
      <div className="w-9 h-9 rounded-xl bg-[#edeae3]" />
      <div className="space-y-2 flex-1">
        <div className="h-3 bg-[#edeae3] rounded w-24" />
        <div className="h-7 bg-[#edeae3] rounded w-16" />
      </div>
    </div>
  );
}

function BarChart({ data, loading }) {
  if (loading) {
    return (
      <div className="flex items-end gap-2 h-40 px-2 animate-pulse">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="flex-1 bg-[#edeae3] rounded-t" style={{ height: `${30 + Math.random() * 60}%` }} />
        ))}
      </div>
    );
  }

  if (!data?.length) {
    return <div className="flex items-center justify-center h-40 text-[#71717a] text-sm">No data available</div>;
  }

  const max = Math.max(...data.map(d => d.count || d.value || 0), 1);

  return (
    <div className="flex gap-1 items-end h-40 px-1">
      {data.map((d, i) => {
        const val = d.count || d.value || 0;
        const heightPct = Math.max((val / max) * 100, 2);
        return (
          <div key={i} className="flex-1 flex flex-col items-center gap-1">
            <span className="text-[10px] text-[#71717a]">{val}</span>
            <div
              className="w-full bg-[#da5c40] rounded-t transition-all"
              style={{ height: `${heightPct}%` }}
              title={`${d.label || d.date || d._id}: ${val}`}
            />
            <span className="text-[9px] text-[#71717a] truncate w-full text-center">
              {(d.label || d.date || d._id || '').slice(-5)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export default function AdminOverviewPage() {
  const [range, setRange] = useState('7');
  const [overview, setOverview] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [analyticsMetric, setAnalyticsMetric] = useState('registrations');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchOverview({ days: range });
      setOverview(data);
    } catch (e) {
      setError(e?.response?.data?.message || 'Failed to load overview');
    } finally {
      setLoading(false);
    }
  }, [range]);

  const loadAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    try {
      const data = await fetchAnalytics({ metric: analyticsMetric, days: range });
      setAnalytics(data);
    } catch {
      setAnalytics(null);
    } finally {
      setAnalyticsLoading(false);
    }
  }, [analyticsMetric, range]);

  useEffect(() => { loadOverview(); }, [loadOverview]);
  useEffect(() => { loadAnalytics(); }, [loadAnalytics]);

  const stats = overview
    ? [
        { icon: Users, label: 'Total Users', value: overview.totalUsers },
        { icon: UserPlus, label: 'New Users', value: overview.newUsers },
        { icon: UserX, label: 'Suspended', value: overview.suspendedUsers },
        { icon: FileText, label: 'Total Posts', value: overview.totalPosts },
        { icon: Camera, label: 'Active Stories', value: overview.activeStories },
        { icon: MessageSquare, label: 'Total Comments', value: overview.totalComments },
        { icon: Flag, label: 'Total Reports', value: overview.totalReports },
        { icon: AlertTriangle, label: 'Pending Reports', value: overview.pendingReports, accent: (overview.pendingReports || 0) > 0 },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Header + Range Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#1c1c1e]">Overview</h2>
          <p className="text-sm text-[#71717a]">Platform health at a glance</p>
        </div>
        <div className="flex gap-1 bg-[#f2efe8] p-1 rounded-xl">
          {RANGES.map(r => (
            <button
              key={r.value}
              onClick={() => setRange(r.value)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                range === r.value
                  ? 'bg-white text-[#1c1c1e] shadow-sm'
                  : 'text-[#71717a] hover:text-[#1c1c1e]'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-center justify-between">
          <p className="text-sm text-red-600">{error}</p>
          <button
            onClick={loadOverview}
            className="flex items-center gap-1 text-sm text-red-600 hover:text-red-700 font-medium"
          >
            <RefreshCw className="w-4 h-4" /> Retry
          </button>
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
        {loading
          ? Array.from({ length: 8 }).map((_, i) => <SkeletonCard key={i} />)
          : stats.map((s, i) => <StatCard key={i} {...s} />)
        }
      </div>

      {/* Analytics Chart */}
      <div className="bg-white rounded-2xl border border-[#ece8de] p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <h3 className="font-semibold text-[#1c1c1e]">Activity Trend</h3>
          <div className="flex gap-1 bg-[#f2efe8] p-1 rounded-xl">
            {['registrations', 'posts', 'reports'].map(m => (
              <button
                key={m}
                onClick={() => setAnalyticsMetric(m)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors capitalize ${
                  analyticsMetric === m
                    ? 'bg-white text-[#1c1c1e] shadow-sm'
                    : 'text-[#71717a] hover:text-[#1c1c1e]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
        <BarChart data={analytics?.data || analytics} loading={analyticsLoading} />
      </div>
    </div>
  );
}
