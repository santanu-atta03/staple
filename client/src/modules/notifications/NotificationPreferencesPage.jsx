import { useEffect, useState } from "react";
import {
  Bell,
  BellOff,
  Clock,
  Mail,
  Smartphone,
  Trash2,
  Lock,
  Send,
  CheckCircle2,
} from "lucide-react";
import { usePushNotifications } from "./usePushNotifications";
import {
  fetchNotificationPreferences,
  updateNotificationPreferences,
  fetchPushDevices,
  removePushDevice,
  sendTestPushNotification,
} from "./notification.api";

const CATEGORY_LABELS = [
  { key: "likesAndReactions", label: "Likes & Reactions" },
  { key: "commentsAndReplies", label: "Comments & Replies" },
  { key: "mentionsAndTags", label: "Mentions & Tags" },
  { key: "followsAndRequests", label: "Follows & Requests" },
  { key: "directMessages", label: "Direct Messages" },
  { key: "liveAndStories", label: "Live & Stories" },
  { key: "monetizationAndEarnings", label: "Monetization & Earnings" },
  { key: "accountAndSecurity", label: "Account & Security", lockedEmail: true },
];

export default function NotificationPreferencesPage() {
  const push = usePushNotifications();
  const [prefs, setPrefs] = useState(null);
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState("");

  const loadAll = async () => {
    setLoading(true);
    try {
      const [p, d] = await Promise.all([
        fetchNotificationPreferences(),
        fetchPushDevices(),
      ]);
      setPrefs(p);
      setDevices(d);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleToggleChannel = async (cat, channel) => {
    if (!prefs) return;
    if (cat === "accountAndSecurity" && channel === "email") return;
    const nextVal = !prefs.channels[cat][channel];
    const updated = await updateNotificationPreferences({
      channels: {
        [cat]: { ...prefs.channels[cat], [channel]: nextVal },
      },
    });
    setPrefs(updated);
  };

  const handlePause = async (hours) => {
    const globalPauseUntil = hours
      ? new Date(Date.now() + hours * 3600000).toISOString()
      : null;
    const updated = await updateNotificationPreferences({ globalPauseUntil });
    setPrefs(updated);
    setStatusMsg(hours ? `Notifications paused for ${hours}h.` : "Notifications resumed.");
  };

  const handleQuietHoursChange = async (patch) => {
    const tz =
      prefs?.quietHours?.timezone ||
      Intl.DateTimeFormat().resolvedOptions().timeZone ||
      "UTC";
    const updated = await updateNotificationPreferences({
      quietHours: { ...prefs.quietHours, timezone: tz, ...patch },
    });
    setPrefs(updated);
  };

  const handleDigestChange = async (frequency) => {
    const updated = await updateNotificationPreferences({
      emailDigest: { ...prefs.emailDigest, frequency },
    });
    setPrefs(updated);
  };

  const handleTestPush = async () => {
    const res = await sendTestPushNotification();
    setStatusMsg(`Test push sent (${res.sent || 0} device(s) reached).`);
  };

  if (loading || !prefs) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <div className="h-48 animate-pulse rounded-3xl bg-[#f0eee9] dark:bg-neutral-800" />
      </div>
    );
  }

  const isPaused =
    prefs.globalPauseUntil && new Date(prefs.globalPauseUntil) > new Date();

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">
          Notification & Email Preferences
        </h1>
        <p className="text-xs text-neutral-500">
          Control browser push, quiet hours, email digests, and per-category channels.
        </p>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {statusMsg}
        </div>
      )}

      {/* Push Notifications & Devices */}
      <div className="rounded-3xl border border-[#ece8de] bg-white p-5 shadow-xs space-y-4 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Smartphone className="h-5 w-5 text-[#1863dc]" />
            <div>
              <h2 className="text-sm font-bold">Browser & Device Push</h2>
              <p className="text-[11px] text-neutral-500">
                Permission: <span className="font-semibold">{push.permission}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {push.isSubscribed ? (
              <>
                <button
                  type="button"
                  onClick={handleTestPush}
                  className="flex items-center gap-1 rounded-xl bg-[#f3f0e8] px-3 py-1.5 text-xs font-semibold hover:bg-[#e5e0d5] dark:bg-neutral-800 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" /> Test Push
                </button>
                <button
                  type="button"
                  disabled={push.loading}
                  onClick={async () => {
                    await push.unsubscribe();
                    await loadAll();
                  }}
                  className="rounded-xl border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  Disable Push
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={push.loading || !push.isSupported}
                onClick={async () => {
                  await push.subscribe();
                  await loadAll();
                }}
                className="flex items-center gap-1.5 rounded-xl bg-neutral-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-white dark:text-black cursor-pointer"
              >
                <Bell className="h-3.5 w-3.5" /> Enable Push
              </button>
            )}
          </div>
        </div>

        {devices.length > 0 && (
          <div className="space-y-1.5 border-t border-[#ece8de] pt-3 dark:border-neutral-800">
            <p className="text-[11px] font-semibold text-neutral-500">
              Connected Devices ({devices.length})
            </p>
            {devices.map((dev) => (
              <div
                key={dev._id}
                className="flex items-center justify-between rounded-xl bg-[#faf9f5] px-3 py-2 text-xs dark:bg-neutral-800"
              >
                <span className="truncate">
                  {dev.deviceId} ({dev.platform})
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await removePushDevice(dev.endpoint);
                    await loadAll();
                  }}
                  className="text-red-500 hover:text-red-700 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pause All & Quiet Hours */}
      <div className="rounded-3xl border border-[#ece8de] bg-white p-5 shadow-xs space-y-4 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BellOff className="h-4 w-4 text-neutral-700 dark:text-neutral-300" />
            <h2 className="text-sm font-bold">Pause & Quiet Hours</h2>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[1, 4, 24].map((hrs) => (
              <button
                key={hrs}
                type="button"
                onClick={() => handlePause(hrs)}
                className="rounded-lg bg-[#f3f0e8] px-2.5 py-1 text-[11px] font-semibold hover:bg-[#e7e2d7] dark:bg-neutral-800 cursor-pointer"
              >
                Pause {hrs}h
              </button>
            ))}
            {isPaused && (
              <button
                type="button"
                onClick={() => handlePause(0)}
                className="rounded-lg bg-neutral-900 px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-white dark:text-black cursor-pointer"
              >
                Resume
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ece8de] pt-3 dark:border-neutral-800">
          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(prefs.quietHours?.enabled)}
              onChange={(e) =>
                handleQuietHoursChange({ enabled: e.target.checked })
              }
            />
            <Clock className="h-3.5 w-3.5" />
            Enable Quiet Hours ({prefs.quietHours?.timezone || "UTC"})
          </label>
          <div className="flex items-center gap-2 text-xs">
            <select
              value={prefs.quietHours?.startHour ?? 22}
              onChange={(e) =>
                handleQuietHoursChange({ startHour: Number(e.target.value) })
              }
              className="rounded-lg border border-[#ece8de] bg-[#faf9f5] px-2 py-1 dark:border-neutral-700 dark:bg-neutral-800"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, "0")}:00
                </option>
              ))}
            </select>
            <span>to</span>
            <select
              value={prefs.quietHours?.endHour ?? 7}
              onChange={(e) =>
                handleQuietHoursChange({ endHour: Number(e.target.value) })
              }
              className="rounded-lg border border-[#ece8de] bg-[#faf9f5] px-2 py-1 dark:border-neutral-700 dark:bg-neutral-800"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, "0")}:00
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Channel Matrix */}
      <div className="rounded-3xl border border-[#ece8de] bg-white p-5 shadow-xs space-y-4 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold">Channel Matrix</h2>
          <div className="flex items-center gap-2 text-xs">
            <Mail className="h-3.5 w-3.5 text-neutral-500" />
            <span>Digest:</span>
            <select
              value={prefs.emailDigest?.frequency || "weekly"}
              onChange={(e) => handleDigestChange(e.target.value)}
              className="rounded-lg border border-[#ece8de] bg-[#faf9f5] px-2 py-1 text-xs dark:border-neutral-700 dark:bg-neutral-800"
            >
              <option value="off">Off</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </div>
        </div>

        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[#ece8de] text-neutral-500 dark:border-neutral-800">
              <th className="py-2 text-left">Category</th>
              <th className="py-2 text-center">In-App</th>
              <th className="py-2 text-center">Push</th>
              <th className="py-2 text-center">Email</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ece8de] dark:divide-neutral-800">
            {CATEGORY_LABELS.map(({ key, label, lockedEmail }) => {
              const row = prefs.channels?.[key] || {};
              return (
                <tr key={key}>
                  <td className="py-2.5 font-medium">{label}</td>
                  {["inApp", "push", "email"].map((ch) => {
                    const locked = lockedEmail && ch === "email";
                    return (
                      <td key={ch} className="py-2.5 text-center">
                        {locked ? (
                          <span
                            title="Mandatory security emails cannot be disabled"
                            className="inline-flex items-center justify-center text-neutral-400"
                          >
                            <Lock className="h-3.5 w-3.5" />
                          </span>
                        ) : (
                          <input
                            type="checkbox"
                            checked={Boolean(row[ch])}
                            onChange={() => handleToggleChannel(key, ch)}
                            className="cursor-pointer"
                          />
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
