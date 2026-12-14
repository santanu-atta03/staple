import { useEffect, useState } from "react";
import {
  BadgeCheck,
  CheckCircle2,
  Clock,
  AlertCircle,
  Plus,
  Trash2,
} from "lucide-react";
import {
  fetchVerificationStatus,
  applyForVerification,
  withdrawVerification,
  fetchCategories,
} from "./professional.api";
import VerifiedBadge from "./VerifiedBadge";

export default function VerificationRequestPage() {
  const [statusData, setStatusData] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [requestedBadgeType, setRequestedBadgeType] = useState("creator");
  const [legalFullName, setLegalFullName] = useState("");
  const [knownAs, setKnownAs] = useState("");
  const [category, setCategory] = useState("Digital Creator");
  const [country, setCountry] = useState("");
  const [documentType, setDocumentType] = useState("government_id");
  const [documentFrontUrl, setDocumentFrontUrl] = useState("");
  const [notabilityLinks, setNotabilityLinks] = useState([
    { url: "", description: "" },
  ]);

  const loadStatus = async () => {
    setLoading(true);
    try {
      const [st, cats] = await Promise.all([
        fetchVerificationStatus(),
        fetchCategories(),
      ]);
      setStatusData(st);
      setCategories(cats);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      const cleanLinks = notabilityLinks.filter((l) => l.url.trim());
      await applyForVerification({
        requestedBadgeType,
        legalFullName,
        knownAs,
        category,
        country,
        documentType,
        documentFrontUrl,
        notabilityLinks: cleanLinks,
      });
      setSuccess("Verification application submitted for review.");
      await loadStatus();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to submit verification request");
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async () => {
    if (!statusData?.latestRequest?._id) return;
    setSubmitting(true);
    try {
      await withdrawVerification(statusData.latestRequest._id);
      setSuccess("Application withdrawn.");
      await loadStatus();
    } catch (err) {
      setError(err.response?.data?.message || "Could not withdraw application");
    } finally {
      setSubmitting(false);
    }
  };

  const v = statusData?.verification || {};
  const latest = statusData?.latestRequest;
  const elig = statusData?.eligibility || {};

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 space-y-6">
      <div className="flex items-center gap-3">
        <BadgeCheck className="h-7 w-7 text-[#1d9bf0]" />
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">
            Request Verification
          </h1>
          <p className="text-xs text-neutral-500">
            Confirm authenticity for public figures, creators, and businesses.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="h-40 animate-pulse rounded-3xl bg-[#f0eee9] dark:bg-neutral-800" />
      ) : v.isVerified ? (
        <div className="rounded-3xl border border-emerald-200 bg-emerald-50 p-6 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
            <VerifiedBadge isVerified badgeType={v.badgeType} size="lg" />
            <span>Your account is verified ({v.badgeType})</span>
          </div>
          <p className="text-xs text-emerald-800">
            Verified on {v.verifiedAt ? new Date(v.verifiedAt).toLocaleDateString() : "recently"}.
          </p>
        </div>
      ) : (
        <>
          {/* Eligibility Checklist */}
          <div className="rounded-2xl border border-[#ece8de] bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <p className="text-xs font-bold mb-2">Account Eligibility Checklist</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {[
                { label: "Email Verified", ok: elig.emailVerified },
                { label: "Profile Photo", ok: elig.hasAvatar },
                { label: "Bio Completed", ok: elig.hasBio },
              ].map((item) => (
                <div key={item.label} className="flex items-center gap-1.5">
                  <CheckCircle2
                    className={`h-3.5 w-3.5 ${
                      item.ok ? "text-emerald-600" : "text-neutral-300"
                    }`}
                  />
                  <span className={item.ok ? "text-neutral-800 dark:text-neutral-200" : "text-neutral-400"}>
                    {item.label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {latest && ["pending", "under_review"].includes(latest.status) && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                  <Clock className="h-4 w-4" />
                  <span>Application Status: {latest.status.replace("_", " ").toUpperCase()}</span>
                </div>
                {latest.status === "pending" && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleWithdraw}
                    className="rounded-lg border border-amber-300 px-3 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                  >
                    Withdraw
                  </button>
                )}
              </div>
              <p className="text-xs text-amber-800">
                Submitted on {new Date(latest.submittedAt).toLocaleDateString()} for{" "}
                <strong>{latest.requestedBadgeType}</strong> badge.
              </p>
            </div>
          )}

          {latest?.status === "rejected" && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-4 space-y-1 text-xs text-red-800">
              <div className="flex items-center gap-2 font-bold">
                <AlertCircle className="h-4 w-4" />
                <span>Previous Application Rejected</span>
              </div>
              {latest.rejectionReason && <p>Reason: {latest.rejectionReason}</p>}
              {statusData?.inCooldown && (
                <p>
                  You can re-apply after{" "}
                  {new Date(statusData.nextEligibleAt).toLocaleDateString()}.
                </p>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
              {error}
            </div>
          )}
          {success && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
              {success}
            </div>
          )}

          {(!latest || !["pending", "under_review"].includes(latest.status)) &&
            !statusData?.inCooldown && (
              <form
                onSubmit={handleSubmit}
                className="space-y-4 rounded-3xl border border-[#ece8de] bg-white p-6 shadow-xs dark:border-neutral-800 dark:bg-neutral-900"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Badge Type</label>
                    <select
                      value={requestedBadgeType}
                      onChange={(e) => setRequestedBadgeType(e.target.value)}
                      className="w-full rounded-xl border border-[#ece8de] bg-[#faf9f5] px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800"
                    >
                      <option value="creator">Creator (Blue)</option>
                      <option value="business">Business (Gold)</option>
                      <option value="official">Official (Purple)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Category</label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full rounded-xl border border-[#ece8de] bg-[#faf9f5] px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800"
                    >
                      {(categories.length ? categories : ["Digital Creator"]).map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Legal Full Name *</label>
                    <input
                      type="text"
                      required
                      value={legalFullName}
                      onChange={(e) => setLegalFullName(e.target.value)}
                      className="w-full rounded-xl border border-[#ece8de] bg-[#faf9f5] px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Known As (Optional)</label>
                    <input
                      type="text"
                      value={knownAs}
                      onChange={(e) => setKnownAs(e.target.value)}
                      className="w-full rounded-xl border border-[#ece8de] bg-[#faf9f5] px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Country / Region *</label>
                    <input
                      type="text"
                      required
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full rounded-xl border border-[#ece8de] bg-[#faf9f5] px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">ID Document Type *</label>
                    <select
                      value={documentType}
                      onChange={(e) => setDocumentType(e.target.value)}
                      className="w-full rounded-xl border border-[#ece8de] bg-[#faf9f5] px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800"
                    >
                      <option value="government_id">Government ID</option>
                      <option value="passport">Passport</option>
                      <option value="drivers_license">Driver&apos;s License</option>
                      <option value="business_registration">Business Registration</option>
                      <option value="tax_filing">Tax Filing</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Document URL (Private KYC Upload) *
                  </label>
                  <input
                    type="text"
                    required
                    value={documentFrontUrl}
                    onChange={(e) => setDocumentFrontUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-[#ece8de] bg-[#faf9f5] px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold">
                      Notability Links ({notabilityLinks.length}/5)
                    </label>
                    {notabilityLinks.length < 5 && (
                      <button
                        type="button"
                        onClick={() =>
                          setNotabilityLinks((p) => [...p, { url: "", description: "" }])
                        }
                        className="flex items-center gap-1 text-[11px] font-semibold text-blue-600 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" /> Add Link
                      </button>
                    )}
                  </div>
                  {notabilityLinks.map((lnk, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="url"
                        value={lnk.url}
                        onChange={(e) =>
                          setNotabilityLinks((prev) =>
                            prev.map((l, i) => (i === idx ? { ...l, url: e.target.value } : l))
                          )
                        }
                        placeholder="https://press-or-portfolio.com"
                        className="flex-1 rounded-xl border border-[#ece8de] bg-[#faf9f5] px-3 py-1.5 text-xs dark:border-neutral-700 dark:bg-neutral-800"
                      />
                      {notabilityLinks.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setNotabilityLinks((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-red-500 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-xl bg-neutral-900 px-5 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-white dark:text-black cursor-pointer"
                  >
                    {submitting ? "Submitting..." : "Submit Application"}
                  </button>
                </div>
              </form>
            )}
        </>
      )}
    </div>
  );
}
