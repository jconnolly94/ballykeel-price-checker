import type { Database } from "better-sqlite3";
import { hashPassword } from "../src/server/credentials";

// Public test credentials for the local demo only.
const accounts = [
  { username: "staff", password: "Desk-47", name: "Ballykeel parts desk", role: "staff", level: null },
  { username: "river", password: "River-21", name: "River Garage", role: "garage", level: "Bronze" },
  { username: "hill", password: "Hill-32", name: "Hill Garage", role: "garage", level: "Silver" },
  { username: "bay", password: "Bay-43", name: "Bay Garage", role: "garage", level: "Gold" },
];

export async function addDemoAccounts(db: Database) {
  const exists = db.prepare("SELECT 1 FROM accounts WHERE username = ?");
  const missing = accounts.filter((account) => !exists.get(account.username));
  const hashes = await Promise.all(missing.map((account) => hashPassword(account.password)));

  const insert = db.prepare(`
    INSERT INTO accounts (username, password_hash, display_name, role, price_level)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(username) DO NOTHING
  `);
  const save = db.transaction(() => {
    let added = 0;
    for (const [i, account] of missing.entries()) {
      added += insert.run(account.username, hashes[i], account.name, account.role, account.level).changes;
    }
    return added;
  });
  return save();
}
