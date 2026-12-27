import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "../src/server/database";

let db: ReturnType<typeof openDatabase>;

beforeEach(() => {
  db = openDatabase(":memory:");
});

afterEach(() => {
  db.close();
});

function addAccount(role: string | null, level: string | null) {
  return db.prepare(`
    INSERT INTO accounts (username, password_hash, display_name, role, price_level)
    VALUES ('test', 'fixture-hash', 'Test account', ?, ?)
  `).run(role, level);
}

describe("accounts", () => {
  it.each([
    ["staff", null],
    ["garage", "Bronze"],
    ["garage", "Silver"],
    ["garage", "Gold"],
  ])("accepts %s with level %s", (role, level) => {
    expect(addAccount(role, level).changes).toBe(1);
  });

  it.each([
    ["garage", null],
    ["staff", "Gold"],
    ["garage", "Platinum"],
    ["other", null],
    [null, null],
  ])("rejects %s with level %s", (role, level) => {
    expect(() => addAccount(role, level)).toThrow(/constraint failed/);
  });

  it("requires a unique username and a password hash", () => {
    addAccount("staff", null);
    expect(() => addAccount("garage", "Gold")).toThrow(/UNIQUE constraint/);
    expect(() => db.exec("UPDATE accounts SET password_hash = NULL"))
      .toThrow(/NOT NULL constraint/);
  });

  it.each([
    ["garage", "Silver", null],
    ["staff", null, "Gold"],
  ])("preserves the %s account when an invalid level change fails", (role, level, next) => {
    addAccount(role, level);
    const change = db.prepare("UPDATE accounts SET price_level = ?");
    expect(() => change.run(next)).toThrow(/CHECK constraint/);
    expect(db.prepare("SELECT price_level FROM accounts").get()).toEqual({ price_level: level });
  });
});

describe("sessions", () => {
  it("requires an existing account", () => {
    const signIn = db.prepare("INSERT INTO sessions (token_hash, account_id, expires_at) VALUES (?, ?, ?)");
    expect(() => signIn.run("test-hash", 1, 2000000000)).toThrow(/FOREIGN KEY constraint/);
    const account = addAccount("staff", null);
    expect(signIn.run("test-hash", account.lastInsertRowid, 2000000000).changes).toBe(1);
  });
});

function addPart(number: string, cents: number | null, stock: number) {
  return db.prepare(`
    INSERT INTO parts (part_number, description, list_price_cents, stock)
    VALUES (?, 'Test part', ?, ?)
  `).run(number, cents, stock);
}

describe("parts", () => {
  it("allows zero stock and enforces a single entry per part number", () => {
    expect(addPart("WPR-2400", 1420, 0).changes).toBe(1);
    expect(() => addPart("WPR-2400", 1500, 1)).toThrow(/UNIQUE constraint/);
  });

  it.each([
    [-1, 1],
    [995, -1],
    [995.5, 1],
    [995, 1.5],
  ])("rejects invalid cents or stock (%s, %s)", (cents, stock) => {
    expect(() => addPart("FLT-0310", cents, stock)).toThrow(/CHECK constraint|cannot store REAL/);
  });

  it("keeps the first part and accepts another after a missing price is rejected", () => {
    addPart("FLT-0310", 995, 140);
    expect(() => addPart("EXH-7710", null, 15)).toThrow(/NOT NULL constraint/);
    addPart("WPR-2400", 1420, 0);

    expect(db.prepare("SELECT part_number FROM parts ORDER BY part_number").pluck().all())
      .toEqual(["FLT-0310", "WPR-2400"]);
  });
});
