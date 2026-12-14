const nodemailer = require("nodemailer");
const NotificationDeliveryLog = require("./notification-delivery-log.model");

let cachedTransporter = null;
let transportOverride = null;

const setEmailTransportOverride = (transporter) => {
  transportOverride = transporter;
};

const getTransporter = () => {
  if (transportOverride) return transportOverride;
  if (cachedTransporter) return cachedTransporter;

  if (process.env.SMTP_HOST && process.env.SMTP_USER) {
    cachedTransporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  } else {
    // Safe non-network JSON transport for dev/test environments without SMTP
    cachedTransporter = nodemailer.createTransport({ jsonTransport: true });
  }
  return cachedTransporter;
};

const escapeHtml = (str = "") =>
  String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const renderEmailTemplate = (templateName, data = {}) => {
  const appUrl = process.env.CLIENT_URL || "http://localhost:5173";
  const apiUrl = process.env.API_URL || "http://localhost:5000/api/v1";
  const unsubUrl = data.unsubscribeToken
    ? `${apiUrl}/notifications/unsubscribe?token=${encodeURIComponent(
        data.unsubscribeToken
      )}&category=${encodeURIComponent(data.category || "all")}`
    : "";

  const title = escapeHtml(data.title || "Staple Notification");
  const body = escapeHtml(data.body || "");
  const ctaUrl = data.deepLink ? `${appUrl}${data.deepLink}` : appUrl;
  const ctaLabel = escapeHtml(data.ctaLabel || "Open Staple");

  let heading = title;
  if (templateName === "welcome_verification") heading = "Welcome to Staple";
  else if (templateName === "password_reset_security") heading = "Security Alert";
  else if (templateName === "monetization_receipt") heading = "Creator Earnings & Receipt";
  else if (templateName === "activity_digest") heading = "Your Staple Activity Digest";

  const html = `
<!DOCTYPE html>
<html>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f7f5ef; padding:24px; color:#1b1c19;">
  <div style="max-width:560px; margin:0 auto; background:#ffffff; border-radius:16px; padding:28px; border:1px solid #ece8de;">
    <h2 style="margin:0 0 12px; font-size:20px;">${heading}</h2>
    <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#3f3f46;">${body}</p>
    <a href="${escapeHtml(ctaUrl)}" style="display:inline-block; background:#18181b; color:#ffffff; text-decoration:none; padding:10px 18px; border-radius:10px; font-size:13px; font-weight:600;">${ctaLabel}</a>
    ${
      unsubUrl
        ? `<p style="margin-top:24px; padding-top:16px; border-top:1px solid #ece8de; font-size:11px; color:#71717a;">
             Don't want these emails? <a href="${escapeHtml(unsubUrl)}" style="color:#1863dc;">One-click unsubscribe</a>.
           </p>`
        : ""
    }
  </div>
</body>
</html>`.trim();

  const text = `${heading}\n\n${data.body || ""}\n\nOpen: ${ctaUrl}${
    unsubUrl ? `\n\nUnsubscribe: ${unsubUrl}` : ""
  }`;

  return { html, text, unsubUrl };
};

const sendTransactionalEmail = async ({
  userId,
  to,
  templateName = "generic_notification",
  subject,
  data = {},
  category = "all",
  unsubscribeToken = "",
  idempotencyKey = null,
  notificationId = null,
}) => {
  if (!to) return { status: "failed", error: "Missing recipient email" };

  if (idempotencyKey) {
    const existing = await NotificationDeliveryLog.findOne({
      idempotencyKey,
      status: { $in: ["sent", "delivered"] },
    }).lean();
    if (existing) {
      return { status: "deduplicated", logId: existing._id };
    }
  }

  const { html, text, unsubUrl } = renderEmailTemplate(templateName, {
    ...data,
    category,
    unsubscribeToken,
  });

  const transporter = getTransporter();
  const from = process.env.EMAIL_FROM || "Staple <no-reply@staple.local>";
  const mailOptions = {
    from,
    to,
    subject: subject || data.title || "Staple Notification",
    html,
    text,
    headers: unsubUrl
      ? {
          "List-Unsubscribe": `<${unsubUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        }
      : undefined,
  };

  let lastErr = null;
  let attempts = 0;
  for (let i = 0; i < 3; i++) {
    attempts += 1;
    try {
      const info = await transporter.sendMail(mailOptions);
      await NotificationDeliveryLog.create({
        notificationId,
        userId,
        channel: "email",
        templateOrEvent: templateName,
        idempotencyKey: idempotencyKey || undefined,
        status: "sent",
        providerMessageId: info?.messageId || "",
        attemptCount: attempts,
        sentAt: new Date(),
      }).catch(() => {});
      return { status: "sent", messageId: info?.messageId || "", attempts };
    } catch (err) {
      lastErr = err;
      if (i < 2) {
        await new Promise((r) => setTimeout(r, 50 * Math.pow(2, i)));
      }
    }
  }

  await NotificationDeliveryLog.create({
    notificationId,
    userId,
    channel: "email",
    templateOrEvent: templateName,
    idempotencyKey: idempotencyKey || undefined,
    status: "failed",
    errorMessage: String(lastErr?.message || "Email failed").slice(0, 300),
    attemptCount: attempts,
  }).catch(() => {});

  return { status: "failed", error: lastErr?.message || "Email failed", attempts };
};

module.exports = {
  setEmailTransportOverride,
  renderEmailTemplate,
  sendTransactionalEmail,
};
