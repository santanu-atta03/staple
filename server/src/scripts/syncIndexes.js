const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });

const mongoose = require("mongoose");
const connectDB = require("../config/database");

// Load all models so Mongoose registers every schema & index
const modelPaths = [
  "../modules/users/user.model",
  "../modules/users/block.model",
  "../modules/users/restrict.model",
  "../modules/users/report.model",
  "../modules/users/search-history.model",
  "../modules/auth/session.model",
  "../modules/posts/post.model",
  "../modules/comments/comment.model",
  "../modules/likes/like.model",
  "../modules/follows/follow.model",
  "../modules/follows/follow-request.model",
  "../modules/feed/feed.model",
  "../modules/bookmarks/bookmark.model",
  "../modules/engagement/reaction.model",
  "../modules/engagement/share.model",
  "../modules/stories/story.model",
  "../modules/stories/story-sticker-response.model",
  "../modules/messages/conversation.model",
  "../modules/messages/message.model",
  "../modules/notifications/notification.model",
  "../modules/notifications/push-subscription.model",
  "../modules/notifications/notification-preference.model",
  "../modules/notifications/notification-delivery-log.model",
  "../modules/tagging/hashtag.model",
  "../modules/tagging/hashtag-usage.model",
  "../modules/tagging/mention.model",
  "../modules/tagging/media-tag.model",
  "../modules/professional/verification-request.model",
  "../modules/professional/creator-analytics-daily.model",
  "../modules/professional/profile-interaction-event.model",
  "../modules/security/security-audit-log.model",
  "../modules/security/content-report.model",
  "../modules/security/blocked-domain-pattern.model",
  "../modules/admin/adminActionLog.model",
  "../modules/admin/platformSettings.model",
];

async function syncAllIndexes() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) {
    throw new Error("MongoDB is not connected");
  }

  for (const rel of modelPaths) {
    require(rel);
  }

  const names = mongoose.modelNames();
  for (const name of names) {
    const model = mongoose.model(name);
    await model.syncIndexes();
    console.log(`[syncIndexes] Synced ${name}`);
  }

  await mongoose.disconnect();
  console.log(`[syncIndexes] Completed (${names.length} models).`);
}

if (require.main === module) {
  syncAllIndexes()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("[syncIndexes] Failed:", err);
      process.exit(1);
    });
}

module.exports = { syncAllIndexes };
