import { BadgeCheck, ShieldCheck } from "lucide-react";

const BADGE_META = {
  creator: {
    label: "Verified Creator",
    colorClass: "text-[#1d9bf0]",
    Icon: BadgeCheck,
  },
  business: {
    label: "Verified Business",
    colorClass: "text-amber-500",
    Icon: BadgeCheck,
  },
  official: {
    label: "Official Account",
    colorClass: "text-violet-600",
    Icon: ShieldCheck,
  },
};

export default function VerifiedBadge({
  isVerified = false,
  badgeType = "none",
  size = "sm",
  className = "",
}) {
  if (!isVerified || badgeType === "none") return null;

  const meta = BADGE_META[badgeType] || BADGE_META.creator;
  const Icon = meta.Icon;
  const sizeClass =
    size === "lg" ? "h-5 w-5" : size === "md" ? "h-4 w-4" : "h-3.5 w-3.5";

  return (
    <span
      title={meta.label}
      aria-label={meta.label}
      tabIndex={0}
      className={`inline-flex items-center align-middle shrink-0 focus:outline-none ${meta.colorClass} ${className}`}
    >
      <Icon className={sizeClass} aria-hidden="true" />
    </span>
  );
}
