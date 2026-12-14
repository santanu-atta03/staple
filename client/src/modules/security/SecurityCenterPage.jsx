import { useEffect, useState } from "react";
import {
  ShieldCheck,
  Smartphone,
  Laptop,
  LogOut,
  KeyRound,
  History,
  EyeOff,
  Plus,
  X,
  Copy,
  CheckCircle2,
} from "lucide-react";
import {
  fetch2FAStatus,
  setup2FA,
  verifySetup2FA,
  disable2FA,
  fetchActiveSessions,
  revokeSession,
  revokeAllOtherSessions,
  fetchSecurityAuditLogs,
  fetchHiddenWords,
  updateHiddenWords,
} from "./security.api";

export default function SecurityCenterPage() {
  const [twoFAEnabled, setTwoFAEnabled] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [logs, setLogs] = useState([]);
  const [hiddenWords, setHiddenWords] = useState([]);
  const [newWord, setNewWord] = useState("");
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // 2FA Setup state
  const [setupData, setSetupData] = useState(null);
  const [passwordInput, setPasswordInput] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [backupCodes, setBackupCodes] = useState(null);
  const [showDisable, setShowDisable] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [s2fa, sess, audit, words] = await Promise.all([
        fetch2FAStatus(),
        fetchActiveSessions(),
        fetchSecurityAuditLogs(),
        fetchHiddenWords(),
      ]);
      setTwoFAEnabled(Boolean(s2fa.enabled));
      setSessions(sess);
      setLogs(audit.items || []);
      setHiddenWords(words);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleStart2FA = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    try {
      const res = await setup2FA(passwordInput);
      setSetupData(res);
      setPasswordInput("");
    } catch (err) {
      setErrorMsg(err.response?.data?.message || "Failed to start 2FA setup");
    }
  };

  const handleVerifySetup = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    try {
      const res = await verifySetup2FA(codeInput);
      setTwoFAEnabled(true);
      setBackupCodes(res.backupCodes || []);
      setSetupData(null);
      setCodeInput("");
      setStatusMsg("Two-Factor Authentication enabled!");
      loadAll();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || "Invalid 6-digit code");
    }
  };

  const handleDisable2FA = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    try {
      await disable2FA(passwordInput, codeInput);
      setTwoFAEnabled(false);
      setShowDisable(false);
      setPasswordInput("");
      setCodeInput("");
      setStatusMsg("Two-Factor Authentication disabled.");
      loadAll();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || "Failed to disable 2FA");
    }
  };

  const handleAddWord = async (e) => {
    e.preventDefault();
    const clean = newWord.trim().toLowerCase();
    if (!clean || hiddenWords.includes(clean)) return;
    const next = await updateHiddenWords([...hiddenWords, clean]);
    setHiddenWords(next);
    setNewWord("");
  };

  const handleRemoveWord = async (w) => {
    const next = await updateHiddenWords(hiddenWords.filter((x) => x !== w));
    setHiddenWords(next);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <div className="h-48 animate-pulse rounded-3xl bg-[#f0eee9] dark:bg-neutral-800" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">
          Security & Privacy Center
        </h1>
        <p className="text-xs text-neutral-500">
          Manage Two-Factor Authentication, active device sessions, security logs, and hidden words.
        </p>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
          {errorMsg}
        </div>
      )}

      {/* 2FA Card */}
      <div className="rounded-3xl border border-[#ece8de] bg-white p-5 shadow-xs space-y-4 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            <div>
              <h2 className="text-sm font-bold">Two-Factor Authentication (2FA)</h2>
              <p className="text-[11px] text-neutral-500">
                Protect your account with an authenticator app and 10 backup recovery codes.
              </p>
            </div>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              twoFAEnabled
                ? "bg-emerald-100 text-emerald-800"
                : "bg-neutral-100 text-neutral-600"
            }`}
          >
            {twoFAEnabled ? "Enabled" : "Off"}
          </span>
        </div>

        {!twoFAEnabled && !setupData && (
          <form onSubmit={handleStart2FA} className="flex flex-wrap gap-2">
            <input
              type="password"
              required
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Confirm current password to enable 2FA"
              className="flex-1 rounded-xl border border-[#ece8de] bg-[#faf9f5] px-3 py-1.5 text-xs dark:border-neutral-700 dark:bg-neutral-800"
            />
            <button
              type="submit"
              className="rounded-xl bg-neutral-900 px-4 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-black cursor-pointer"
            >
              Set Up 2FA
            </button>
          </form>
        )}

        {setupData && (
          <form onSubmit={handleVerifySetup} className="space-y-3 border-t border-[#ece8de] pt-3">
            <div className="flex flex-wrap items-center gap-4">
              <img
                src={setupData.qrDataUrl}
                alt="2FA QR Code"
                className="h-32 w-32 rounded-xl border border-[#ece8de]"
              />
              <div className="flex-1 space-y-2 text-xs">
                <p className="font-semibold">Scan with Google Authenticator / Authy</p>
                <p className="font-mono text-[11px] bg-[#faf9f5] p-2 rounded-lg break-all dark:bg-neutral-800">
                  Secret: {setupData.manualSecret}
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value)}
                    placeholder="Enter 6-digit code"
                    className="flex-1 rounded-xl border border-[#ece8de] px-3 py-1.5 text-xs dark:border-neutral-700 dark:bg-neutral-800"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    Verify & Enable
                  </button>
                </div>
              </div>
            </div>
          </form>
        )}

        {backupCodes && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between font-bold text-amber-900">
              <span>Save Your 10 Recovery Backup Codes</span>
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(backupCodes.join("\n"))}
                className="flex items-center gap-1 text-[11px] underline cursor-pointer"
              >
                <Copy className="h-3 w-3" /> Copy All
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 font-mono text-[11px]">
              {backupCodes.map((c) => (
                <div key={c} className="rounded bg-white px-2 py-1 text-center font-semibold">
                  {c}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setBackupCodes(null)}
              className="rounded-lg bg-amber-900 px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
            >
              I have saved these codes
            </button>
          </div>
        )}

        {twoFAEnabled && (
          <div>
            {!showDisable ? (
              <button
                type="button"
                onClick={() => setShowDisable(true)}
                className="rounded-xl border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
              >
                Disable 2FA
              </button>
            ) : (
              <form onSubmit={handleDisable2FA} className="flex flex-wrap gap-2">
                <input
                  type="password"
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Password"
                  className="rounded-xl border border-[#ece8de] px-3 py-1.5 text-xs"
                />
                <input
                  type="text"
                  required
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="6-digit or backup code"
                  className="rounded-xl border border-[#ece8de] px-3 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  Confirm Disable
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Active Sessions */}
      <div className="rounded-3xl border border-[#ece8de] bg-white p-5 shadow-xs space-y-4 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#1863dc]" />
            <h2 className="text-sm font-bold">Where You&apos;re Logged In ({sessions.length})</h2>
          </div>
          {sessions.length > 1 && (
            <button
              type="button"
              onClick={async () => {
                await revokeAllOtherSessions();
                setStatusMsg("Logged out of all other devices.");
                loadAll();
              }}
              className="flex items-center gap-1 rounded-xl border border-red-200 px-3 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
            >
              <LogOut className="h-3 w-3" /> Log out all other devices
            </button>
          )}
        </div>

        <div className="space-y-2">
          {sessions.map((s) => {
            const Icon = s.deviceInfo?.deviceType === "mobile" ? Smartphone : Laptop;
            return (
              <div
                key={s.sessionId}
                className="flex items-center justify-between rounded-2xl bg-[#faf9f5] px-3.5 py-2.5 text-xs dark:bg-neutral-800"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon className="h-4 w-4 shrink-0 text-neutral-600" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold truncate">
                        {s.deviceInfo?.browser || "Browser"} on {s.deviceInfo?.os || "OS"}
                      </span>
                      {s.isCurrent && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          Current session
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-500">
                      {s.ipAddress || "IP hidden"} · Active{" "}
                      {new Date(s.lastActiveAt).toLocaleString()}
                    </p>
                  </div>
                </div>
                {!s.isCurrent && (
                  <button
                    type="button"
                    onClick={async () => {
                      await revokeSession(s.sessionId);
                      loadAll();
                    }}
                    className="rounded-lg border border-neutral-200 px-2.5 py-1 text-[11px] font-semibold hover:bg-neutral-100 cursor-pointer"
                  >
                    Log out
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Hidden Words */}
      <div className="rounded-3xl border border-[#ece8de] bg-white p-5 shadow-xs space-y-3 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-center gap-2">
          <EyeOff className="h-4 w-4 text-neutral-600" />
          <h2 className="text-sm font-bold">Hidden Words Filter</h2>
        </div>
        <form onSubmit={handleAddWord} className="flex gap-2">
          <input
            type="text"
            value={newWord}
            onChange={(e) => setNewWord(e.target.value)}
            placeholder="Add word or phrase to auto-hide in comments..."
            className="flex-1 rounded-xl border border-[#ece8de] bg-[#faf9f5] px-3 py-1.5 text-xs dark:border-neutral-700 dark:bg-neutral-800"
          />
          <button
            type="submit"
            className="flex items-center gap-1 rounded-xl bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-black cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </form>
        <div className="flex flex-wrap gap-1.5">
          {hiddenWords.map((w) => (
            <span
              key={w}
              className="inline-flex items-center gap-1 rounded-full bg-[#f3f0e8] px-3 py-1 text-xs font-medium dark:bg-neutral-800"
            >
              {w}
              <button type="button" onClick={() => handleRemoveWord(w)} className="cursor-pointer">
                <X className="h-3 w-3 text-neutral-500 hover:text-red-500" />
              </button>
            </span>
          ))}
        </div>
      </div>

      {/* Security Audit Log */}
      <div className="rounded-3xl border border-[#ece8de] bg-white p-5 shadow-xs space-y-3 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-neutral-600" />
          <h2 className="text-sm font-bold">Recent Security Activity</h2>
        </div>
        <div className="space-y-1.5 max-h-60 overflow-y-auto text-xs">
          {logs.length === 0 ? (
            <p className="text-neutral-500">No security events recorded yet.</p>
          ) : (
            logs.map((l) => (
              <div
                key={l._id}
                className="flex items-center justify-between rounded-xl bg-[#faf9f5] px-3 py-2 dark:bg-neutral-800"
              >
                <span className="font-semibold capitalize">
                  {String(l.eventType).replace(/_/g, " ")}
                </span>
                <span className="text-[11px] text-neutral-500">
                  {new Date(l.createdAt).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
