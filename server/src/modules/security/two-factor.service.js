const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const argon2 = require("argon2");
const QRCode = require("qrcode");
const User = require("../users/user.model");
const Session = require("../auth/session.model");
const SecurityAuditLog = require("./security-audit-log.model");
const notificationDispatcher = require("../notifications/notification-dispatcher.service");
const { getAccessSecret } = require("../../utils/token.utils");

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

const getEncryptionKey = () => {
  const raw =
    process.env.TWO_FACTOR_ENCRYPTION_KEY ||
    process.env.JWT_ACCESS_SECRET ||
    "staple-dev-2fa-encryption-key-32b";
  return crypto.createHash("sha256").update(raw).digest();
};

const encryptSecret = (plaintext) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
};

const decryptSecret = (payload) => {
  if (!payload) return null;
  const [ivHex, tagHex, dataHex] = String(payload).split(":");
  if (!ivHex || !tagHex || !dataHex) return null;
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    getEncryptionKey(),
    Buffer.from(ivHex, "hex")
  );
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
};

const generateBase32Secret = (bytes = 20) => {
  const buf = crypto.randomBytes(bytes);
  let bits = 0;
  let value = 0;
  let output = "";
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
};

const base32Decode = (str) => {
  const clean = String(str).toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out = [];
  for (let i = 0; i < clean.length; i++) {
    value = (value << 5) | BASE32_ALPHABET.indexOf(clean[i]);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
};

const generateTOTP = (secretBase32, stepOffset = 0, timeMs = Date.now()) => {
  const counter = Math.floor(timeMs / 1000 / 30) + stepOffset;
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter), 0);
  const key = base32Decode(secretBase32);
  const hmac = crypto.createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    1000000;
  return String(code).padStart(6, "0");
};

const verifyTOTP = (secretBase32, token, window = 1) => {
  const clean = String(token || "").trim();
  if (!/^\d{6}$/.test(clean)) return false;
  for (let offset = -window; offset <= window; offset++) {
    const expected = generateTOTP(secretBase32, offset);
    if (
      crypto.timingSafeEqual(Buffer.from(clean), Buffer.from(expected))
    ) {
      return true;
    }
  }
  return false;
};

const hashBackupCode = (code) =>
  crypto.createHash("sha256").update(String(code).trim().toUpperCase()).digest("hex");

const generateBackupCodes = (count = 10) => {
  const plain = [];
  const hashed = [];
  for (let i = 0; i < count; i++) {
    const code = crypto
      .randomBytes(5)
      .toString("hex")
      .toUpperCase(); // 10 chars
    plain.push(code);
    hashed.push({ codeHash: hashBackupCode(code), used: false, usedAt: null });
  }
  return { plain, hashed };
};

const signPreAuthToken = (userId) =>
  jwt.sign(
    { sub: userId.toString(), purpose: "2fa_challenge" },
    getAccessSecret(),
    { expiresIn: "5m", issuer: "social-platform", audience: "social-platform-api" }
  );

const verifyPreAuthToken = (token) => {
  const decoded = jwt.verify(token, getAccessSecret(), {
    issuer: "social-platform",
    audience: "social-platform-api",
  });
  if (decoded.purpose !== "2fa_challenge" || !decoded.sub) {
    const err = new Error("Invalid 2FA challenge token");
    err.statusCode = 401;
    throw err;
  }
  return decoded.sub;
};

const verifyUserPassword = async (user, password) => {
  if (!user?.passwordHash) {
    const err = new Error("Password verification required");
    err.statusCode = 400;
    throw err;
  }
  const ok = await argon2.verify(user.passwordHash, password).catch(() => false);
  if (!ok) {
    const err = new Error("Invalid password");
    err.statusCode = 401;
    throw err;
  }
};

const setup2FA = async ({ userId, password }) => {
  const user = await User.findById(userId).select("+passwordHash");
  if (!user) {
    const err = new Error("User not found");
    err.statusCode = 404;
    throw err;
  }
  await verifyUserPassword(user, password);

  const secret = generateBase32Secret();
  user.twoFactor = {
    ...(user.twoFactor || {}),
    pendingSecretEncrypted: encryptSecret(secret),
  };
  await user.save();

  const issuer = "Staple";
  const otpauthUrl = `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(
    user.username
  )}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&digits=6&period=30`;
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl);

  return { otpauthUrl, qrDataUrl, manualSecret: secret };
};

const verifySetup2FA = async ({ userId, code, ipAddress = "", userAgent = "" }) => {
  const user = await User.findById(userId).select(
    "+twoFactor.pendingSecretEncrypted +twoFactor.secretEncrypted +twoFactor.backupCodes"
  );
  if (!user || !user.twoFactor?.pendingSecretEncrypted) {
    const err = new Error("2FA setup has not been initiated");
    err.statusCode = 400;
    throw err;
  }

  const secret = decryptSecret(user.twoFactor.pendingSecretEncrypted);
  if (!verifyTOTP(secret, code, 1)) {
    const err = new Error("Invalid 6-digit authenticator code");
    err.statusCode = 400;
    throw err;
  }

  const { plain, hashed } = generateBackupCodes(10);
  user.twoFactor.enabled = true;
  user.twoFactor.secretEncrypted = user.twoFactor.pendingSecretEncrypted;
  user.twoFactor.pendingSecretEncrypted = null;
  user.twoFactor.backupCodes = hashed;
  user.twoFactor.enabledAt = new Date();
  await user.save();

  await SecurityAuditLog.create({
    userId,
    eventType: "2fa_enabled",
    ipAddress,
    userAgent,
  });

  await notificationDispatcher
    .dispatchNotification({
      recipientId: userId,
      actorId: userId,
      type: "security_alert",
      previewText: "Two-Factor Authentication was enabled on your account.",
      deepLink: "/settings/security",
      priority: "critical",
    })
    .catch(() => {});

  return { enabled: true, backupCodes: plain };
};

const verifyChallengeCodeForUser = async (user, code, ipAddress = "", userAgent = "") => {
  const secret = decryptSecret(user.twoFactor?.secretEncrypted);
  if (secret && verifyTOTP(secret, code, 1)) {
    return { method: "totp" };
  }

  const hash = hashBackupCode(code);
  const idx = (user.twoFactor?.backupCodes || []).findIndex(
    (b) => !b.used && b.codeHash === hash
  );
  if (idx !== -1) {
    user.twoFactor.backupCodes[idx].used = true;
    user.twoFactor.backupCodes[idx].usedAt = new Date();
    await user.save();

    await SecurityAuditLog.create({
      userId: user._id,
      eventType: "2fa_backup_used",
      ipAddress,
      userAgent,
    });
    return { method: "backup_code" };
  }

  const err = new Error("Invalid 2FA or backup code");
  err.statusCode = 401;
  throw err;
};

const regenerateBackupCodes = async ({ userId, password, code }) => {
  const user = await User.findById(userId).select(
    "+passwordHash +twoFactor.secretEncrypted +twoFactor.backupCodes"
  );
  if (!user || !user.twoFactor?.enabled) {
    const err = new Error("2FA is not enabled");
    err.statusCode = 400;
    throw err;
  }
  await verifyUserPassword(user, password);
  await verifyChallengeCodeForUser(user, code);

  const { plain, hashed } = generateBackupCodes(10);
  user.twoFactor.backupCodes = hashed;
  await user.save();

  return { backupCodes: plain };
};

const disable2FA = async ({
  userId,
  password,
  code,
  currentSessionId = null,
  ipAddress = "",
  userAgent = "",
}) => {
  const user = await User.findById(userId).select(
    "+passwordHash +twoFactor.secretEncrypted +twoFactor.backupCodes"
  );
  if (!user || !user.twoFactor?.enabled) {
    const err = new Error("2FA is not enabled");
    err.statusCode = 400;
    throw err;
  }
  await verifyUserPassword(user, password);
  await verifyChallengeCodeForUser(user, code, ipAddress, userAgent);

  user.twoFactor.enabled = false;
  user.twoFactor.secretEncrypted = null;
  user.twoFactor.pendingSecretEncrypted = null;
  user.twoFactor.backupCodes = [];
  await user.save();

  // Revoke other active sessions for safety
  const sessionFilter = { userId, revokedAt: null };
  if (currentSessionId) sessionFilter._id = { $ne: currentSessionId };
  await Session.updateMany(sessionFilter, {
    $set: { revokedAt: new Date(), revokedReason: "2fa_disabled" },
  });

  await SecurityAuditLog.create({
    userId,
    eventType: "2fa_disabled",
    ipAddress,
    userAgent,
  });

  await notificationDispatcher
    .dispatchNotification({
      recipientId: userId,
      actorId: userId,
      type: "security_alert",
      previewText: "Two-Factor Authentication was disabled on your account.",
      deepLink: "/settings/security",
      priority: "critical",
    })
    .catch(() => {});

  return { enabled: false };
};

module.exports = {
  encryptSecret,
  decryptSecret,
  generateTOTP,
  verifyTOTP,
  signPreAuthToken,
  verifyPreAuthToken,
  setup2FA,
  verifySetup2FA,
  verifyChallengeCodeForUser,
  regenerateBackupCodes,
  disable2FA,
};
