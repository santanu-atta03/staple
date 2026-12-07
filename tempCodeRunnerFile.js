/* global use */
// MongoDB Playground
// Use Ctrl+Space inside a snippet or a string literal to trigger completions.

// The current database to use.
use("Staple");

db.users.updateOne(
  { email: "attm1266@gmail.com" },
  {
    $set: {
      role: "admin",
      adminRoles: ["SuperAdmin"]
    }
  }
)