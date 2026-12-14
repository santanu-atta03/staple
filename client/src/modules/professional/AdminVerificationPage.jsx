import { useEffect, useState } from "react";
import { BadgeCheck, Check, X, ShieldOff, ExternalLink } from "lucide-react";
import {
  adminFetchVerificationRequests,
  adminReviewVerificationRequest,
  adminRevokeVerification,
} from "./professional.api";

export default function AdminVerificationPage() {
  const [status, setStatus] = useState("pending");
  const [requests, setRequests] = useState([]);
  const [selected, setSelected] = useState(null);
  const [badgeType, setBadgeType] = useState("creator");
  const [rejectionReason, setRejectionReason] = useState("");
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const data = await adminFetchVerificationRequests({ status, limit: 30 });
      setRequests(data.items || []);
    } catch {
      setRequests([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [status]);

  const handleApprove = async (reqItem) => {
    await adminReviewVerificationRequest(reqItem._id, {
      action: "approve",
      badgeType: badgeType || reqItem.requestedBadgeType,
    });
    setSelected(null);
    await load();
  };

  const handleReject = async (reqItem) => {
    if (!rejectionReason.trim()) return;
    await adminReviewVerificationRequest(reqItem._id, {
      action: "reject",
      rejectionReason: rejectionReason.trim(),
      cooldownDays: 30,
    });
    setRejectionReason("");
    setSelected(null);
    await load();
  };

  const handleRevoke = async (userId) => {
    const reason = window.prompt("Enter revocation reason:");
    if (!reason || reason.trim().length < 3) return;
    await adminRevokeVerification(userId, reason.trim());
    setSelected(null);
    await load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BadgeCheck className="h-5 w-5 text-[#1d9bf0]" />
          <h1 className="text-xl font-bold text-[#1c1c1e]">Verification Queue</h1>
        </div>
        <div className="flex items-center gap-1.5">
          {["pending", "approved", "rejected", "all"].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold capitalize cursor-pointer ${
                status === s
                  ? "bg-black text-white"
                  : "bg-[#edeae3] text-[#3f3f46]"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#ece8de] bg-white">
        {loading ? (
          <div className="p-8 text-center text-xs text-neutral-500">Loading queue...</div>
        ) : requests.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-500">
            No {status} verification requests.
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#ece8de] bg-[#faf9f5] text-[11px] uppercase text-neutral-500">
              <tr>
                <th className="px-4 py-3">Applicant</th>
                <th className="px-4 py-3">Legal Name</th>
                <th className="px-4 py-3">Badge</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ece8de]">
              {requests.map((r) => (
                <tr key={r._id} className="hover:bg-[#faf9f5]">
                  <td className="px-4 py-3 font-semibold">
                    @{r.userId?.username || "unknown"}
                  </td>
                  <td className="px-4 py-3">{r.legalFullName}</td>
                  <td className="px-4 py-3 capitalize">{r.requestedBadgeType}</td>
                  <td className="px-4 py-3 capitalize">{r.status}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(r);
                        setBadgeType(r.requestedBadgeType || "creator");
                      }}
                      className="rounded-lg bg-black px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#ece8de] pb-3">
              <h2 className="text-base font-bold">
                Inspect @{selected.userId?.username}
              </h2>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="text-neutral-400 hover:text-black cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <p><strong>Legal Name:</strong> {selected.legalFullName}</p>
              <p><strong>Category:</strong> {selected.category} · <strong>Country:</strong> {selected.country}</p>
              <p><strong>Document Type:</strong> {selected.documentType}</p>
              <p>
                <strong>KYC Document:</strong>{" "}
                <a
                  href={selected.documentFrontUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                >
                  View Document <ExternalLink className="h-3 w-3" />
                </a>
              </p>
              {selected.notabilityLinks?.length > 0 && (
                <div>
                  <strong>Notability Links:</strong>
                  <ul className="list-disc pl-5 mt-1">
                    {selected.notabilityLinks.map((l, i) => (
                      <li key={i}>
                        <a href={l.url} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">
                          {l.url}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {selected.status === "pending" && (
              <div className="space-y-3 border-t border-[#ece8de] pt-3">
                <div className="flex items-center gap-2">
                  <select
                    value={badgeType}
                    onChange={(e) => setBadgeType(e.target.value)}
                    className="rounded-xl border border-[#ece8de] px-3 py-1.5 text-xs"
                  >
                    <option value="creator">Creator Badge</option>
                    <option value="business">Business Badge</option>
                    <option value="official">Official Badge</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleApprove(selected)}
                    className="flex items-center gap-1 rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" /> Approve
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder="Rejection reason..."
                    className="flex-1 rounded-xl border border-[#ece8de] px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleReject(selected)}
                    className="rounded-xl bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              </div>
            )}

            {selected.userId?.verification?.isVerified && (
              <div className="border-t border-[#ece8de] pt-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => handleRevoke(selected.userId._id)}
                  className="flex items-center gap-1 rounded-xl border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <ShieldOff className="h-3.5 w-3.5" /> Revoke Badge
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
