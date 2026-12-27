import { createHash, randomBytes } from "node:crypto";
import type { Database } from "better-sqlite3";
import { verifyCredentials } from "./credentials";

const sessionLifetimeMs = 9 * 60 * 60 * 1000;

export const priceLevels = ["Bronze", "Silver", "Gold"] as const;
export type PriceLevel = (typeof priceLevels)[number];
export type SessionAccount = { id: number; displayName: string } & (
  | { role: "staff"; priceLevel: null }
  | { role: "garage"; priceLevel: PriceLevel }
);

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function signIn(db: Database, username: string, password: string) {
  const account = await verifyCredentials(db, username, password);
  if (!account.ok) return account;

  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const expiresAt = now + sessionLifetimeMs;
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
  db.prepare(`
    INSERT INTO sessions (token_hash, account_id, expires_at) VALUES (?, ?, ?)
  `).run(hashToken(token), account.accountId, expiresAt);

  return { ok: true, token, expiresAt } as const;
}

export function getSessionAccount(db: Database, token: string | undefined): SessionAccount | null {
  if (!token) return null;

  // Read the current role and level on every request. Activity never moves the deadline.
  const account = db.prepare<[string, number], SessionAccount>(`
    SELECT a.id, a.display_name AS displayName, a.role, a.price_level AS priceLevel
    FROM sessions s JOIN accounts a ON a.id = s.account_id
    WHERE s.token_hash = ? AND s.expires_at > ?
  `).get(hashToken(token), Date.now());
  return account ?? null;
}

export function signOut(db: Database, token: string | undefined) {
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
}
