import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Briefcase,
  Sparkles,
  User as UserIcon,
  Plus,
  Trash2,
  CheckCircle2,
  BarChart3,
  BadgeCheck,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import {
  fetchCategories,
  switchAccountType,
  updateProfessionalProfile,
} from "./professional.api";
import api from "../../api/axios";

const BUTTON_TYPE_OPTIONS = [
  { value: "book_now", label: "Book Now" },
  { value: "view_shop", label: "View Shop" },
  { value: "learn_more", label: "Learn More" },
  { value: "reserve", label: "Reserve" },
  { value: "order_food", label: "Order Food" },
  { value: "get_quote", label: "Get Quote" },
  { value: "email", label: "Email" },
  { value: "call", label: "Call" },
];

export default function ProfessionalSettingsPage() {
  const { user } = useAuth();
  const [accountType, setAccountType] = useState(user?.accountType || "personal");
  const [categories, setCategories] = useState([]);
  const [category, setCategory] = useState(user?.professionalProfile?.category || "Digital Creator");
  const [displayCategoryOnProfile, setDisplayCategoryOnProfile] = useState(
    user?.professionalProfile?.displayCategoryOnProfile ?? true
  );
  const [displayContactInfoOnProfile, setDisplayContactInfoOnProfile] = useState(
    user?.professionalProfile?.displayContactInfoOnProfile ?? false
  );
  const [publicEmail, setPublicEmail] = useState(user?.professionalProfile?.publicEmail || "");
  const [publicPhone, setPublicPhone] = useState(user?.professionalProfile?.publicPhone || "");
  const [city, setCity] = useState(user?.professionalProfile?.businessAddress?.city || "");
  const [country, setCountry] = useState(user?.professionalProfile?.businessAddress?.country || "");
  const [actionButtons, setActionButtons] = useState(
    user?.professionalProfile?.actionButtons || []
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetchCategories().then(setCategories).catch(() => {});
    if (user?.username) {
      api
        .get(`/users/profile/${encodeURIComponent(user.username)}`)
        .then(({ data }) => {
          const u = data.user;
          if (!u) return;
          setAccountType(u.accountType || "personal");
          if (u.professionalProfile) {
            setCategory(u.professionalProfile.category || "Digital Creator");
            setDisplayCategoryOnProfile(
              u.professionalProfile.displayCategoryOnProfile ?? true
            );
            setDisplayContactInfoOnProfile(
              u.professionalProfile.displayContactInfoOnProfile ?? false
            );
            setPublicEmail(u.professionalProfile.publicEmail || "");
            setPublicPhone(u.professionalProfile.publicPhone || "");
            setCity(u.professionalProfile.businessAddress?.city || "");
            setCountry(u.professionalProfile.businessAddress?.country || "");
            setActionButtons(u.professionalProfile.actionButtons || []);
          }
        })
        .catch(() => {});
    }
  }, [user?.username]);

  const handleSwitch = async (nextType) => {
    setError("");
    setMessage("");
    setSaving(true);
    try {
      await switchAccountType({
        accountType: nextType,
        category,
        displayCategoryOnProfile,
        confirmDowngrade: true,
      });
      setAccountType(nextType);
      setMessage(`Switched to ${nextType} account.`);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to switch account type");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setSaving(true);
    try {
      await updateProfessionalProfile({
        category,
        displayCategoryOnProfile,
        displayContactInfoOnProfile,
        publicEmail,
        publicPhone,
        businessAddress: { city, country },
        actionButtons,
      });
      setMessage("Professional profile saved.");
    } catch (err) {
      setError(err.response?.data?.message || "Failed to save professional profile");
    } finally {
      setSaving(false);
    }
  };

  const addActionButton = () => {
    if (actionButtons.length >= 3) return;
    setActionButtons((prev) => [
      ...prev,
      { type: "learn_more", label: "Learn More", url: "https://", isActive: true },
    ]);
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">
            Professional Account
          </h1>
          <p className="text-xs text-neutral-500">
            Switch to Creator or Business to unlock analytics, action buttons, and verification.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {accountType !== "personal" && (
            <Link
              to="/dashboard/professional"
              className="flex items-center gap-1.5 rounded-xl bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-black"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Dashboard
            </Link>
          )}
          <Link
            to="/settings/verification"
            className="flex items-center gap-1.5 rounded-xl border border-[#ece8de] bg-white px-3.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-[#f5f3ee] dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
          >
            <BadgeCheck className="h-3.5 w-3.5 text-[#1d9bf0]" />
            Request Verification
          </Link>
        </div>
      </div>

      {message && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Account Type Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          {
            id: "personal",
            title: "Personal",
            desc: "Standard profile for friends and community.",
            Icon: UserIcon,
          },
          {
            id: "creator",
            title: "Creator",
            desc: "Insights, growth metrics, and creator category.",
            Icon: Sparkles,
          },
          {
            id: "business",
            title: "Business",
            desc: "Contact details, CTA buttons, and brand tools.",
            Icon: Briefcase,
          },
        ].map(({ id, title, desc, Icon }) => {
          const active = accountType === id;
          return (
            <button
              key={id}
              type="button"
              disabled={saving}
              onClick={() => handleSwitch(id)}
              className={`rounded-2xl border p-4 text-left transition cursor-pointer ${
                active
                  ? "border-neutral-900 bg-[#f7f4ec] dark:border-white dark:bg-neutral-800"
                  : "border-[#ece8de] bg-white hover:bg-[#faf9f5] dark:border-neutral-800 dark:bg-neutral-900"
              }`}
            >
              <Icon className="h-5 w-5 mb-2 text-neutral-800 dark:text-neutral-200" />
              <p className="text-sm font-bold text-neutral-900 dark:text-white">
                {title}
              </p>
              <p className="mt-1 text-[11px] text-neutral-500">{desc}</p>
            </button>
          );
        })}
      </div>

      {accountType !== "personal" && (
        <form
          onSubmit={handleSaveProfile}
          className="space-y-5 rounded-3xl border border-[#ece8de] bg-white p-6 shadow-xs dark:border-neutral-800 dark:bg-neutral-900"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-[#ece8de] bg-[#faf9f5] px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800"
              >
                {(categories.length ? categories : ["Digital Creator", "Brand / Business"]).map(
                  (cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  )
                )}
              </select>
            </div>

            <div className="flex flex-col justify-center gap-2 pt-2">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={displayCategoryOnProfile}
                  onChange={(e) => setDisplayCategoryOnProfile(e.target.checked)}
                />
                Display category label on profile
              </label>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={displayContactInfoOnProfile}
                  onChange={(e) => setDisplayContactInfoOnProfile(e.target.checked)}
                />
                Display contact info on profile
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Public Email</label>
              <input
                type="email"
                value={publicEmail}
                onChange={(e) => setPublicEmail(e.target.value)}
                placeholder="contact@brand.com"
                className="w-full rounded-xl border border-[#ece8de] bg-[#faf9f5] px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Public Phone</label>
              <input
                type="text"
                value={publicPhone}
                onChange={(e) => setPublicPhone(e.target.value)}
                placeholder="+15551234567"
                className="w-full rounded-xl border border-[#ece8de] bg-[#faf9f5] px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-xl border border-[#ece8de] bg-[#faf9f5] px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Country</label>
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full rounded-xl border border-[#ece8de] bg-[#faf9f5] px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800"
              />
            </div>
          </div>

          {/* Action Buttons Manager */}
          <div className="space-y-3 border-t border-[#ece8de] pt-4 dark:border-neutral-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">
                Profile Action Buttons ({actionButtons.length}/3)
              </span>
              {actionButtons.length < 3 && (
                <button
                  type="button"
                  onClick={addActionButton}
                  className="flex items-center gap-1 rounded-lg bg-[#f3f0e8] px-2.5 py-1 text-[11px] font-semibold hover:bg-[#e7e2d7] dark:bg-neutral-800 cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  Add Button
                </button>
              )}
            </div>

            {actionButtons.map((btn, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <select
                  value={btn.type}
                  onChange={(e) => {
                    const opt = BUTTON_TYPE_OPTIONS.find((o) => o.value === e.target.value);
                    setActionButtons((prev) =>
                      prev.map((b, i) =>
                        i === idx
                          ? { ...b, type: e.target.value, label: opt?.label || b.label }
                          : b
                      )
                    );
                  }}
                  className="sm:col-span-3 rounded-xl border border-[#ece8de] bg-[#faf9f5] px-2.5 py-1.5 text-xs dark:border-neutral-700 dark:bg-neutral-800"
                >
                  {BUTTON_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={btn.label}
                  onChange={(e) =>
                    setActionButtons((prev) =>
                      prev.map((b, i) => (i === idx ? { ...b, label: e.target.value } : b))
                    )
                  }
                  placeholder="Label"
                  className="sm:col-span-3 rounded-xl border border-[#ece8de] bg-[#faf9f5] px-2.5 py-1.5 text-xs dark:border-neutral-700 dark:bg-neutral-800"
                />
                <input
                  type="text"
                  value={btn.url}
                  onChange={(e) =>
                    setActionButtons((prev) =>
                      prev.map((b, i) => (i === idx ? { ...b, url: e.target.value } : b))
                    )
                  }
                  placeholder="https://..."
                  className="sm:col-span-5 rounded-xl border border-[#ece8de] bg-[#faf9f5] px-2.5 py-1.5 text-xs dark:border-neutral-700 dark:bg-neutral-800"
                />
                <button
                  type="button"
                  onClick={() =>
                    setActionButtons((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="sm:col-span-1 flex h-8 w-8 items-center justify-center rounded-lg text-red-500 hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-neutral-900 px-5 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-white dark:text-black cursor-pointer"
            >
              {saving ? "Saving..." : "Save Professional Profile"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
