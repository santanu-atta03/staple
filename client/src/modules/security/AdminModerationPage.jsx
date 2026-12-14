import { useEffect, useState } from "react";
import { ShieldAlert, Ban, Check, Trash2, Plus, X } from "lucide-react";
import {
  adminFetchModerationReports,
  adminResolveModerationReport,
  adminFetchBlocklist,
  adminAddBlocklistEntry,
  adminRemoveBlocklistEntry,
} from "./security.api";

export default function AdminModerationPage() {
  const [tab, setTab] = useState("reports"); // reports | blocklist
  const [status, setStatus] = useState("pending");
  const [reports, setReports] = useState([]);
  const [selected, setSelected] = useState(null);
  const [action, setAction] = useState("content_removed");
  const [notes, setNotes] = useState("");
  const [blocklist, setBlocklist] = useState([]);
  const [newEntry, setNewEntry] = useState({ type: "domain", value: "", reason: "" });

  const loadReports = async () => {
    const data = await adminFetchModerationReports({ status, limit: 30 }).catch(() => ({
      items: [],
    }));
    setReports(data.items || []);
  };

  const loadBlocklist = async () => {
    const items = await adminFetchBlocklist().catch(() => []);
    setBlocklist(items);
  };

  useEffect(() => {
    if (tab === "reports") loadReports();
    else loadBlocklist();
  }, [tab, status]);

  const handleResolve = async (resolveStatus) => {
    if (!selected) return;
    await adminResolveModerationReport(selected._id, {
      status: resolveStatus,
      action: resolveStatus === "dismissed" ? "none" : action,
      notes,
    });
    setSelected(null);
    setNotes("");
    await loadReports();
  };

  const handleAddBlocklist = async (e) => {
    e.preventDefault();
    if (!newEntry.value.trim()) return;
    await adminAddBlocklistEntry(newEntry);
    setNewEntry({ type: "domain", value: "", reason: "" });
    await loadBlocklist();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-[#da5c40]" />
          <h1 className="text-xl font-bold text-[#1c1c1e]">
            Trust &amp; Safety Moderation
          </h1>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab("reports")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === "reports" ? "bg-black text-white" : "bg-[#edeae3] text-[#3f3f46]"
            }`}
          >
            Reports Queue
          </button>
          <button
            type="button"
            onClick={() => setTab("blocklist")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === "blocklist" ? "bg-black text-white" : "bg-[#edeae3] text-[#3f3f46]"
            }`}
          >
            Blocked Domains &amp; Patterns
          </button>
        </div>
      </div>

      {tab === "reports" ? (
        <>
          <div className="flex gap-1.5">
            {["pending", "action_taken", "dismissed", "all"].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatus(s)}
                className={`rounded-xl px-3 py-1 text-xs font-semibold capitalize cursor-pointer ${
                  status === s ? "bg-black text-white" : "bg-[#edeae3] text-[#3f3f46]"
                }`}
              >
                {s.replace("_", " ")}
              </button>
            ))}
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#ece8de] bg-white">
            {reports.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-500">
                No {status} reports.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#ece8de] bg-[#faf9f5] text-[11px] uppercase text-neutral-500">
                  <tr>
                    <th className="px-4 py-3">Target</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3">Priority</th>
                    <th className="px-4 py-3">Owner</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ece8de]">
                  {reports.map((r) => (
                    <tr key={r._id} className="hover:bg-[#faf9f5]">
                      <td className="px-4 py-3 font-semibold">{r.targetType}</td>
                      <td className="px-4 py-3 capitalize">{r.reason.replace(/_/g, " ")}</td>
                      <td className="px-4 py-3 uppercase font-bold text-[10px]">
                        {r.priority}
                      </td>
                      <td className="px-4 py-3">@{r.targetOwnerId?.username || "user"}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelected(r)}
                          className="rounded-lg bg-black px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          Review
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      ) : (
        <div className="space-y-4 rounded-2xl border border-[#ece8de] bg-white p-5">
          <form onSubmit={handleAddBlocklist} className="flex flex-wrap gap-2">
            <select
              value={newEntry.type}
              onChange={(e) => setNewEntry((p) => ({ ...p, type: e.target.value }))}
              className="rounded-xl border border-[#ece8de] px-3 py-1.5 text-xs"
            >
              <option value="domain">Domain</option>
              <option value="keyword">Keyword</option>
              <option value="regex">Regex</option>
            </select>
            <input
              type="text"
              required
              value={newEntry.value}
              onChange={(e) => setNewEntry((p) => ({ ...p, value: e.target.value }))}
              placeholder="evil-phish.com"
              className="flex-1 rounded-xl border border-[#ece8de] px-3 py-1.5 text-xs"
            />
            <input
              type="text"
              value={newEntry.reason}
              onChange={(e) => setNewEntry((p) => ({ ...p, reason: e.target.value }))}
              placeholder="Reason"
              className="rounded-xl border border-[#ece8de] px-3 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="flex items-center gap-1 rounded-xl bg-black px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </form>

          <div className="space-y-2">
            {blocklist.map((b) => (
              <div
                key={b._id}
                className="flex items-center justify-between rounded-xl bg-[#faf9f5] px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-mono font-bold">{b.value}</span>{" "}
                  <span className="text-neutral-500">({b.type})</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await adminRemoveBlocklistEntry(b._id);
                    loadBlocklist();
                  }}
                  className="text-red-500 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#ece8de] pb-3">
              <h2 className="text-base font-bold">
                Review {selected.targetType} Report
              </h2>
              <button type="button" onClick={() => setSelected(null)} className="cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl bg-[#faf9f5] p-3 text-xs space-y-1">
              <p className="font-bold">Preserved Evidence Snapshot</p>
              <p className="text-neutral-700">
                {selected.evidenceSnapshot?.textPreview || "(No text preview)"}
              </p>
            </div>

            <div className="space-y-2">
              <select
                value={action}
                onChange={(e) => setAction(e.target.value)}
                className="w-full rounded-xl border border-[#ece8de] px-3 py-2 text-xs"
              >
                <option value="content_removed">Remove Content + Strike</option>
                <option value="warning_issued">Issue Warning</option>
                <option value="temp_restriction_24h">Restrict 24 Hours</option>
                <option value="temp_restriction_7d">Restrict 7 Days</option>
                <option value="account_suspended">Suspend Account</option>
                <option value="account_banned">Ban Account</option>
              </select>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Moderation notes..."
                className="w-full rounded-xl border border-[#ece8de] px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => handleResolve("dismissed")}
                className="rounded-xl border border-[#ece8de] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Dismiss
              </button>
              <button
                type="button"
                onClick={() => handleResolve("action_taken")}
                className="flex items-center gap-1 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Ban className="h-3.5 w-3.5" /> Take Action
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
