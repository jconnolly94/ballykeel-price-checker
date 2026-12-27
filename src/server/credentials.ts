import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Database } from "better-sqlite3";

const scryptV1 = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const storedHash = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{64})$/;

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 32, scryptV1, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  if (!password) throw new Error("A password is required.");
  const salt = randomBytes(16);
  const hash = await deriveKey(password, salt);
  return `scrypt-v1:${salt.toString("hex")}:${hash.toString("hex")}`;
}

type CredentialResult = { ok: true; accountId: number } | { ok: false; error: string };

export async function verifyCredentials(
  db: Database,
  username: string,
  password: string,
): Promise<CredentialResult> {
  const account = db.prepare<[string], { id: number; passwordHash: string }>(`
    SELECT id, password_hash AS passwordHash FROM accounts WHERE username = ?
  `).get(username.trim());

  // Do the same expensive work for unknown users instead of returning early.
  const stored = storedHash.exec(account?.passwordHash ?? "");
  const salt = stored ? Buffer.from(stored[1], "hex") : Buffer.alloc(16);
  const expected = stored ? Buffer.from(stored[2], "hex") : Buffer.alloc(32);
  const candidate = await deriveKey(password, salt);
  const matches = timingSafeEqual(candidate, expected);

  if (!account || !stored || !matches) {
    return { ok: false, error: "Check your username and password and try again." };
  }
  return { ok: true, accountId: account.id };
}
