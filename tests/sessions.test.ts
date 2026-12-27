import { createHash } from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { hashPassword } from "../src/server/credentials";
import { openDatabase } from "../src/server/database";
import { getSessionAccount, signIn, signOut } from "../src/server/sessions";

let db: ReturnType<typeof openDatabase>;
let hashA: string;
let hashB: string;

beforeAll(async () => {
  hashA = await hashPassword("Garage A passphrase");
  hashB = await hashPassword("Garage B passphrase");
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T08:30:00Z"));
  db = openDatabase(":memory:");
  db.prepare(`
    INSERT INTO accounts (id, username, password_hash, display_name, role, price_level)
    VALUES (2, 'garage-a', ?, 'Garage A', 'garage', 'Bronze'),
           (3, 'garage-b', ?, 'Garage B', 'garage', 'Gold')
  `).run(hashA, hashB);
});

afterEach(() => {
  vi.useRealTimers();
  db.close();
});

async function login(garage: "A" | "B" = "A") {
  const result = await signIn(db, "garage-" + garage.toLowerCase(), "Garage " + garage + " passphrase");
  if (!result.ok) throw new Error(result.error);
  return result;
}

describe("sessions", () => {
  it("expires exactly nine hours after sign-in, even after a recent lookup", async () => {
    const { token, expiresAt } = await login();
    expect(expiresAt).toBe(Date.parse("2026-12-01T17:30:00Z"));

    vi.setSystemTime(new Date("2026-12-01T13:15:00Z"));
    expect(getSessionAccount(db, token)?.id).toBe(2);

    vi.setSystemTime(expiresAt - 1);
    expect(getSessionAccount(db, token)?.id).toBe(2);
    vi.setSystemTime(expiresAt);
    expect(getSessionAccount(db, token)).toBeNull();
    vi.setSystemTime(expiresAt + 1);
    expect(getSessionAccount(db, token)).toBeNull();
  });

  it("creates no session when credentials are wrong", async () => {
    expect(await signIn(db, "garage-a", "Wrong password")).toMatchObject({ ok: false });
    expect(db.prepare("SELECT COUNT(*) FROM sessions").pluck().get()).toBe(0);
  });

  it("stores only the token hash and returns just the current account details", async () => {
    const { token, expiresAt } = await login();
    expect(db.prepare("SELECT * FROM sessions").get()).toStrictEqual({
      token_hash: createHash("sha256").update(token).digest("hex"),
      account_id: 2,
      expires_at: expiresAt,
    });
    expect(getSessionAccount(db, token)).toStrictEqual({
      id: 2, displayName: "Garage A", role: "garage", priceLevel: "Bronze",
    });
  });

  it("uses the current price level without extending the session or writing on lookup", async () => {
    const { token } = await login();
    db.exec("UPDATE accounts SET price_level = 'Silver' WHERE id = 2");
    const writes = db.prepare("SELECT total_changes()").pluck();
    const before = writes.get();
    expect(getSessionAccount(db, token)?.priceLevel).toBe("Silver");
    expect(writes.get()).toBe(before);
  });

  it("keeps the garages separate and revokes only the signed-out session", async () => {
    const a = await login("A");
    const b = await login("B");
    expect(getSessionAccount(db, a.token)?.id).toBe(2);
    expect(getSessionAccount(db, b.token)?.id).toBe(3);

    signOut(db, a.token);
    expect(getSessionAccount(db, a.token)).toBeNull();
    expect(getSessionAccount(db, b.token)?.id).toBe(3);
  });

  it("issues different tokens for separate sign-ins to the same account", async () => {
    const first = await login();
    const second = await login();
    expect(first.token).not.toEqual(second.token);
    signOut(db, first.token);
    expect(getSessionAccount(db, first.token)).toBeNull();
    expect(getSessionAccount(db, second.token)?.id).toBe(2);
  });

  it("clears expired sessions at the next successful sign-in", async () => {
    const garage = await login();
    vi.setSystemTime(garage.expiresAt);
    const staffHash = await hashPassword("Test staff passphrase");
    db.prepare(`
      INSERT INTO accounts (id, username, password_hash, display_name, role)
      VALUES (1, 'staff', ?, 'Parts desk', 'staff')
    `).run(staffHash);

    const staff = await signIn(db, "staff", "Test staff passphrase");
    if (!staff.ok) throw new Error(staff.error);
    expect(getSessionAccount(db, staff.token)).toStrictEqual({
      id: 1, displayName: "Parts desk", role: "staff", priceLevel: null,
    });
    expect(db.prepare("SELECT account_id FROM sessions").pluck().all()).toEqual([1]);
  });

  it("rejects a missing or unknown token", () => {
    expect(getSessionAccount(db, undefined)).toBeNull();
    expect(getSessionAccount(db, "not-a-session")).toBeNull();
  });
});
