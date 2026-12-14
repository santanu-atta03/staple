import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Users,
  Eye,
  Heart,
  MousePointerClick,
  TrendingUp,
  Settings,
} from "lucide-react";
import {
  fetchAnalyticsOverview,
  fetchAnalyticsTimeseries,
  fetchTopContent,
  fetchAudienceInsights,
} from "./professional.api";

export default function CreatorDashboardPage() {
  const [range, setRange] = useState("7d");
  const [overview, setOverview] = useState(null);
  const [series, setSeries] = useState([]);
  const [topContent, setTopContent] = useState([]);
  const [audience, setAudience] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const [ov, ts, tc, aud] = await Promise.all([
          fetchAnalyticsOverview(range),
          fetchAnalyticsTimeseries(range),
          fetchTopContent({ range, limit: 8 }),
          fetchAudienceInsights(),
        ]);
        if (!active) return;
        setOverview(ov);
        setSeries(ts);
        setTopContent(tc);
        setAudience(aud);
      } catch (err) {
        if (active) {
          setError(
            err.response?.data?.message ||
              "Switch to a Creator or Business account to view Professional Insights."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [range]);

  if (error) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center space-y-4">
        <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
          {error}
        </p>
        <Link
          to="/settings/professional"
          className="inline-flex items-center gap-2 rounded-xl bg-neutral-900 px-4 py-2 text-xs font-semibold text-white dark:bg-white dark:text-black"
        >
          <Settings className="h-4 w-4" />
          Configure Professional Account
        </Link>
      </div>
    );
  }

  const maxReach = Math.max(1, ...series.map((s) => s.reach || s.profileVisits || 0));

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">
            Professional Dashboard
          </h1>
          <p className="text-xs text-neutral-500">
            Real-time reach, engagement, profile visits, and audience growth.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {["7d", "30d", "90d"].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold uppercase cursor-pointer ${
                range === r
                  ? "bg-neutral-900 text-white dark:bg-white dark:text-black"
                  : "bg-[#f3f0e8] text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: "Accounts Reached",
            value: overview?.accountsReached ?? 0,
            delta: overview?.accountsReachedDelta ?? 0,
            Icon: Eye,
          },
          {
            label: "Content Interactions",
            value: overview?.contentInteractions ?? 0,
            delta: overview?.contentInteractionsDelta ?? 0,
            Icon: Heart,
          },
          {
            label: "Profile Visits",
            value: overview?.profileVisits ?? 0,
            delta: overview?.profileVisitsDelta ?? 0,
            Icon: MousePointerClick,
          },
          {
            label: "Total Followers",
            value: overview?.followersCount ?? 0,
            delta: overview?.netFollowerGrowth ?? 0,
            isRawDelta: true,
            Icon: Users,
          },
        ].map(({ label, value, delta, isRawDelta, Icon }) => (
          <div
            key={label}
            className="rounded-2xl border border-[#ece8de] bg-white p-4 shadow-xs dark:border-neutral-800 dark:bg-neutral-900"
          >
            <div className="flex items-center justify-between text-neutral-500">
              <span className="text-[11px] font-semibold">{label}</span>
              <Icon className="h-4 w-4" />
            </div>
            <p className="mt-2 text-2xl font-bold text-neutral-900 dark:text-white">
              {loading ? "—" : value.toLocaleString()}
            </p>
            <p
              className={`mt-1 text-[11px] font-medium ${
                delta >= 0 ? "text-emerald-600" : "text-red-500"
              }`}
            >
              {delta >= 0 ? `+${delta}` : delta}
              {isRawDelta ? " net" : "% vs prev"}
            </p>
          </div>
        ))}
      </div>

      {/* Reach & Visits Chart */}
      <div className="rounded-3xl border border-[#ece8de] bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-neutral-700 dark:text-neutral-300" />
            <h2 className="text-sm font-bold">Daily Reach & Profile Visits</h2>
          </div>
          <span className="text-xs text-neutral-500">
            Engagement Rate: {overview?.engagementRate ?? 0}%
          </span>
        </div>

        <div className="flex h-40 items-end gap-1.5 pt-4">
          {series.map((pt) => {
            const val = pt.reach || pt.profileVisits || 0;
            const hPct = Math.max(4, Math.round((val / maxReach) * 100));
            return (
              <div
                key={pt.dateKey}
                title={`${pt.dateKey}: ${val} reach, ${pt.engagements} interactions`}
                className="group relative flex-1 flex flex-col items-center justify-end h-full"
              >
                <div
                  style={{ height: `${hPct}%` }}
                  className="w-full rounded-t-md bg-neutral-900/80 transition-all group-hover:bg-[#1d9bf0] dark:bg-white/80"
                />
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Top Content */}
        <div className="lg:col-span-2 rounded-3xl border border-[#ece8de] bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
          <h2 className="text-sm font-bold mb-3">Top Performing Content</h2>
          {topContent.length === 0 ? (
            <p className="py-6 text-center text-xs text-neutral-500">
              No published posts in this range yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {topContent.map((item) => (
                <Link
                  key={item._id}
                  to={`/post/${item._id}`}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[#f0ece4] p-2.5 hover:bg-[#faf9f5] dark:border-neutral-800 dark:hover:bg-neutral-800/50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {item.thumbnail ? (
                      <img
                        src={item.thumbnail}
                        alt=""
                        className="h-11 w-11 rounded-xl object-cover shrink-0"
                      />
                    ) : (
                      <div className="h-11 w-11 rounded-xl bg-[#f3f0e8] dark:bg-neutral-800 shrink-0" />
                    )}
                    <p className="truncate text-xs font-medium text-neutral-800 dark:text-neutral-200">
                      {item.content || "Media post"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-[11px] text-neutral-500">
                    <span>{item.reach} reach</span>
                    <span className="font-semibold text-neutral-900 dark:text-white">
                      {item.engagement} eng.
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Audience Breakdown */}
        <div className="rounded-3xl border border-[#ece8de] bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
          <h2 className="text-sm font-bold mb-3">Audience Demographics</h2>
          {!audience?.meetsPrivacyThreshold ? (
            <div className="rounded-2xl bg-[#faf9f5] p-4 text-xs text-neutral-500 dark:bg-neutral-800">
              Reach at least {audience?.minimumRequired || 10} followers to unlock demographic breakdowns ({audience?.followersCount || 0} current).
            </div>
          ) : (
            <div className="space-y-3">
              {audience.topLocations.map((loc) => (
                <div key={loc.location} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span>{loc.location}</span>
                    <span className="font-semibold">{loc.percentage}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-neutral-100 dark:bg-neutral-800">
                    <div
                      style={{ width: `${loc.percentage}%` }}
                      className="h-full rounded-full bg-[#1d9bf0]"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
