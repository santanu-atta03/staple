const webpush = require("web-push");
const PushSubscription = require("./push-subscription.model");
const NotificationDeliveryLog = require("./notification-delivery-log.model");

let vapidKeys = null;
let customTransport = null;

const getVapidKeys = () => {
  if (vapidKeys) return vapidKeys;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:support@staple.local";

  if (pub && priv) {
    vapidKeys = { publicKey: pub, privateKey: priv, subject };
  } else {
    const generated = webpush.generateVAPIDKeys();
    vapidKeys = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject,
    };
  }
  try {
    webpush.setVapidDetails(
      vapidKeys.subject,
      vapidKeys.publicKey,
      vapidKeys.privateKey
    );
  } catch {
    // ignore invalid env keys in dev
  }
  return vapidKeys;
};

const getVapidPublicKey = () => getVapidKeys().publicKey;

const setPushTransportOverride = (fn) => {
  customTransport = fn;
};

const sendPushToUser = async ({
  userId,
  notificationId = null,
  title,
  body,
  icon = "/staple_logo.svg",
  badge = "/staple_logo.svg",
  image = "",
  tag = "staple-notif",
  data = {},
  idempotencyKey = null,
  templateOrEvent = "push_notification",
}) => {
  const subs = await PushSubscription.find({ userId, isActive: true });
  if (!subs.length) {
    return { sent: 0, failed: 0, deactivated: 0 };
  }

  getVapidKeys();
  const payload = JSON.stringify({
    title,
    body,
    icon,
    badge,
    image: image || undefined,
    tag,
    data: {
      url: data.url || "/notifications",
      notificationId: notificationId ? notificationId.toString() : undefined,
      ...data,
    },
  });

  let sent = 0;
  let failed = 0;
  let deactivated = 0;

  for (const sub of subs) {
    const subKey = idempotencyKey ? `${idempotencyKey}:${sub._id}` : undefined;
    try {
      if (customTransport) {
        await customTransport(sub, payload);
      } else {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.keys?.p256dh, auth: sub.keys?.auth },
          },
          payload
        );
      }
      sub.lastDeliveredAt = new Date();
      sub.failureCount = 0;
      await sub.save();
      sent += 1;

      await NotificationDeliveryLog.create({
        notificationId,
        userId,
        channel: "push",
        templateOrEvent,
        idempotencyKey: subKey,
        status: "sent",
        sentAt: new Date(),
      }).catch(() => {});
    } catch (err) {
      const statusCode = err?.statusCode || err?.status;
      if (statusCode === 404 || statusCode === 410) {
        sub.isActive = false;
        deactivated += 1;
      } else {
        sub.failureCount = (sub.failureCount || 0) + 1;
      }
      await sub.save();
      failed += 1;

      await NotificationDeliveryLog.create({
        notificationId,
        userId,
        channel: "push",
        templateOrEvent,
        idempotencyKey: subKey,
        status: statusCode === 404 || statusCode === 410 ? "bounced" : "failed",
        errorMessage: String(err?.message || "Push delivery failed").slice(0, 300),
      }).catch(() => {});
    }
  }

  return { sent, failed, deactivated };
};

module.exports = {
  getVapidPublicKey,
  setPushTransportOverride,
  sendPushToUser,
};
