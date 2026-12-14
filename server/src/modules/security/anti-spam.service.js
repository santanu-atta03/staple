const crypto = require("crypto");
const redis = require("../../config/redis");
const User = require("../users/user.model");
const BlockedDomainOrPattern = require("./blocked-domain-pattern.model");
const SecurityAuditLog = require("./security-audit-log.model");

let cachedBlocklist = [];
let cacheExpiresAt = 0;

const invalidateBlocklistCache = () => {
  cacheExpiresAt = 0;
};

const getActiveBlocklist = async () => {
  if (Date.now() < cacheExpiresAt) return cachedBlocklist;
  cachedBlocklist = await BlockedDomainOrPattern.find({ isActive: true }).lean();
  cacheExpiresAt = Date.now() + 30000;
  return cachedBlocklist;
};

const extractUrls = (text = "") => {
  const matches =
    String(text || "").match(
      /(https?:\/\/[^\s<>"']+|javascript:[^\s]*|data:[^\s]*)/gi
    ) || [];
  return matches;
};

const containsHiddenWords = (text = "", hiddenWords = []) => {
  if (!text || !Array.isArray(hiddenWords) || hiddenWords.length === 0) {
    return false;
  }
  const lower = String(text).toLowerCase();
  return hiddenWords.some((w) => w && lower.includes(String(w).toLowerCase()));
};

const screenContent = async ({
  userId,
  text = "",
  actionType = "post",
  checkDuplicate = true,
}) => {
  const source = String(text || "").trim();
  if (!source) return { allowed: true };

  // 1. Account restriction check
  const user = await User.findById(userId)
    .select("accountStatus createdAt isSuspended")
    .lean();
  if (user) {
    const state = user.accountStatus?.state || "active";
    if (user.isSuspended || state === "suspended" || state === "banned") {
      const err = new Error("Your account is suspended from creating content");
      err.statusCode = 403;
      throw err;
    }
    if (
      state === "restricted" &&
      user.accountStatus?.restrictedUntil &&
      new Date(user.accountStatus.restrictedUntil) > new Date()
    ) {
      const err = new Error(
        `Account temporarily restricted until ${new Date(
          user.accountStatus.restrictedUntil
        ).toISOString()}`
      );
      err.statusCode = 403;
      throw err;
    }
  }

  // 2. Malicious URLs & dynamic blocklist scan
  const urls = extractUrls(source);
  for (const u of urls) {
    if (/^(javascript|data|vbscript):/i.test(u)) {
      await SecurityAuditLog.create({
        userId,
        eventType: "spam_blocked",
        metadata: { actionType, reason: "dangerous_scheme" },
      }).catch(() => {});
      const err = new Error("Content contains an unsafe URL scheme");
      err.statusCode = 422;
      throw err;
    }
    if (/^https?:\/\/\d{1,3}(\.\d{1,3}){3}/i.test(u)) {
      const err = new Error("Direct IP-address URLs are not permitted");
      err.statusCode = 422;
      throw err;
    }
  }

  // New-account or low-trust link cap
  if (user) {
    const ageHours =
      (Date.now() - new Date(user.createdAt).getTime()) / 3600000;
    const trust = user.accountStatus?.trustScore ?? 100;
    if ((ageHours < 24 || trust < 40) && urls.length > 2) {
      const err = new Error(
        "New or low-trust accounts are limited to 2 links per post"
      );
      err.statusCode = 422;
      throw err;
    }
  }

  const blocklist = await getActiveBlocklist();
  const lower = source.toLowerCase();
  for (const entry of blocklist) {
    let matched = false;
    if (entry.type === "domain") {
      matched = urls.some((u) => u.toLowerCase().includes(entry.value));
    } else if (entry.type === "keyword") {
      matched = lower.includes(entry.value);
    } else if (entry.type === "regex") {
      try {
        matched = new RegExp(entry.value, "i").test(source);
      } catch {
        matched = false;
      }
    }

    if (matched && entry.severity === "block") {
      await SecurityAuditLog.create({
        userId,
        eventType: "spam_blocked",
        metadata: { actionType, matched: entry.value, type: entry.type },
      }).catch(() => {});
      const err = new Error(
        "Content blocked because it contains a prohibited domain or spam pattern"
      );
      err.statusCode = 422;
      throw err;
    }
  }

  // 3. Duplicate / flood detection (120s window)
  if (checkDuplicate && source.length >= 6) {
    const hash = crypto
      .createHash("sha256")
      .update(`${actionType}:${source.toLowerCase()}`)
      .digest("hex");
    const dupKey = `spam:dup:${userId}:${hash}`;
    try {
      const seen = await redis.get(dupKey);
      if (seen) {
        const err = new Error(
          "Duplicate content detected. Please wait before posting the same message again."
        );
        err.statusCode = 429;
        throw err;
      }
      await redis.set(dupKey, "1", "EX", 120);
    } catch (err) {
      if (err.statusCode === 429) throw err;
    }
  }

  return { allowed: true };
};

module.exports = {
  invalidateBlocklistCache,
  getActiveBlocklist,
  containsHiddenWords,
  screenContent,
};
