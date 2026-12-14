import { useState } from "react";
import { Flag, X, CheckCircle2 } from "lucide-react";
import { submitContentReport } from "./security.api";

const REASONS = [
  { value: "spam", label: "Spam or misleading" },
  { value: "harassment_or_hate", label: "Harassment or hate speech" },
  { value: "scam_or_phishing", label: "Scam, fraud, or phishing" },
  { value: "nudity_or_sexual", label: "Nudity or sexual content" },
  { value: "violence_or_dangerous", label: "Violence or dangerous organizations" },
  { value: "impersonation", label: "Impersonation" },
  { value: "misinformation", label: "False information" },
  { value: "other", label: "Something else" },
];

export default function ReportModal({
  isOpen,
  onClose,
  targetType,
  targetId,
  targetUsername = "",
}) {
  const [reason, setReason] = useState("spam");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await submitContentReport({ targetType, targetId, reason, details });
      setSubmitted(true);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to submit report");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl dark:bg-neutral-900">
        <div className="flex items-center justify-between border-b border-[#ece8de] pb-3 dark:border-neutral-800">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Flag className="h-4 w-4 text-red-500" />
            <span>Report {targetType}</span>
          </div>
          <button type="button" onClick={onClose} className="text-neutral-400 hover:text-black cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        {submitted ? (
          <div className="py-6 text-center space-y-3">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
            <p className="text-sm font-bold">Thank you for letting us know</p>
            <p className="text-xs text-neutral-500">
              Your report has been queued for Trust &amp; Safety review
              {targetUsername ? ` regarding @${targetUsername}` : ""}.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-neutral-900 px-5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-black cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              {REASONS.map((r) => (
                <label
                  key={r.value}
                  className="flex items-center gap-2.5 rounded-xl border border-[#ece8de] px-3 py-2 text-xs cursor-pointer hover:bg-[#faf9f5] dark:border-neutral-800 dark:hover:bg-neutral-800"
                >
                  <input
                    type="radio"
                    name="reportReason"
                    checked={reason === r.value}
                    onChange={() => setReason(r.value)}
                  />
                  <span>{r.label}</span>
                </label>
              ))}
            </div>

            <textarea
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Optional context for moderators..."
              className="w-full rounded-xl border border-[#ece8de] bg-[#faf9f5] p-3 text-xs dark:border-neutral-800 dark:bg-neutral-800"
            />

            {error && <p className="text-xs text-red-600">{error}</p>}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-neutral-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? "Submitting..." : "Submit Report"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
