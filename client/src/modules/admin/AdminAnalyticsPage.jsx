import { useState, useEffect, useCallback } from 'react';
import { ChevronDown } from 'lucide-react';
import { fetchAnalytics } from './admin.api';

const METRICS = ['registrations', 'posts', 'reports'];
const RANGES = ['7', '30', '90'];

function BarChart({ data, loading }) {
  if (loading) {
    return (
      <div className="flex items-end gap-2 h-48 px-2 animate-pulse">
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="flex-1 bg-[#edeae3] rounded-t" style={{ height: `${25 + Math.random() * 65}%` }} />
        ))}
      </div>
    );
  }

  if (!data?.length) {
    return <div className="flex items-center justify-center h-48 text-[#71717a] text-sm">No data for this period</div>;
  }

  const max = Math.max(...data.map(d => d.count || d.value || 0), 1);
  const yLabels = [max, Math.round(max * 0.75), Math.round(max * 0.5), Math.round(max * 0.25), 0];

  return (
    <div className="flex gap-4">
      {/* Y-axis */}
      <div className="flex flex-col justify-between h-48 text-right pb-5 pt-1">
        {yLabels.map((v, i) => (
          <span key={i} className="text-[10px] text-[#71717a] w-8">{v}</span>
        ))}
      </div>
      {/* Bars */}
      <div className="flex-1 flex flex-col">
        <div className="flex gap-1 items-end h-48 px-1">
          {data.map((d, i) => {
            const val = d.count || d.value || 0;
            const heightPct = Math.max((val / max) * 100, 1);
            return (
              <div key={i} className="flex-1 flex flex-col items-center gap-0.5">
                <span className="text-[9px] text-[#71717a]">{val || ''}</span>
                <div
                  className="w-full bg-[#da5c40] rounded-t hover:bg-[#c24e35] transition-colors cursor-default"
                  style={{ height: `${heightPct}%` }}
                  title={`${d.label || d.date || d._id}: ${val}`}
                />
              </div>
            );
          })}
        </div>
        {/* X-axis labels */}
        <div className="flex gap-1 px-1 mt-1">
          {data.map((d, i) => (
            <div key={i} className="flex-1 text-center">
              <span className="text-[9px] text-[#71717a] truncate block">
                {(d.label || d.date || d._id || '').replace(/^\d{4}-/, '').slice(0, 5)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function AdminAnalyticsPage() {
  const [metric, setMetric] = useState('registrations');
  const [range, setRange] = useState('30');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchAnalytics({ metric, days: range });
      setData(result?.data || result);
    } catch (e) {
      setError(e?.response?.data?.message || 'Failed to load analytics');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [metric, range]);

  useEffect(() => { load(); }, [load]);

  const total = Array.isArray(data) ? data.reduce((s, d) => s + (d.count || d.value || 0), 0) : 0;
  const peak = Array.isArray(data) ? Math.max(...data.map(d => d.count || d.value || 0), 0) : 0;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[#1c1c1e]">Analytics</h2>
        <p className="text-sm text-[#71717a]">Platform growth and activity trends</p>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap gap-3">
        <div className="relative">
          <select
            value={metric}
            onChange={e => setMetric(e.target.value)}
            className="appearance-none pl-3 pr-8 py-2.5 border border-[#ece8de] rounded-xl text-sm bg-white focus:outline-none focus:border-[#da5c40] cursor-pointer text-[#1c1c1e] capitalize"
          >
            {METRICS.map(m => <option key={m} value={m} className="capitalize">{m.charAt(0).toUpperCase() + m.slice(1)}</option>)}
          </select>
          <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-[#71717a] pointer-events-none" />
        </div>
        <div className="flex gap-1 bg-[#f2efe8] p-1 rounded-xl">
          {RANGES.map(r => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                range === r ? 'bg-white text-[#1c1c1e] shadow-sm' : 'text-[#71717a] hover:text-[#1c1c1e]'
              }`}
            >
              {r} Days
            </button>
          ))}
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-[#ece8de] p-5">
          <p className="text-sm text-[#71717a] mb-1">Total ({range} days)</p>
          <p className="text-3xl font-bold text-[#1c1c1e]">{loading ? '—' : total.toLocaleString()}</p>
        </div>
        <div className="bg-white rounded-2xl border border-[#ece8de] p-5">
          <p className="text-sm text-[#71717a] mb-1">Peak Day</p>
          <p className="text-3xl font-bold text-[#1c1c1e]">{loading ? '—' : peak.toLocaleString()}</p>
        </div>
      </div>

      {/* Chart */}
      <div className="bg-white rounded-2xl border border-[#ece8de] p-5">
        <h3 className="font-semibold text-[#1c1c1e] mb-4 capitalize">{metric} over {range} days</h3>
        {error ? (
          <div className="flex items-center justify-center h-48 text-[#da5c40] text-sm">{error}</div>
        ) : (
          <BarChart data={Array.isArray(data) ? data : []} loading={loading} />
        )}
      </div>
    </div>
  );
}
