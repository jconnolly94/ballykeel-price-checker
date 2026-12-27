import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hashPassword, verifyCredentials } from "../src/server/credentials";
import { openDatabase } from "../src/server/database";

const password = "Test garage passphrase";
const failure = { ok: false, error: "Check your username and password and try again." };
let garageHash: string;
let db: ReturnType<typeof openDatabase>;

beforeAll(async () => {
  garageHash = await hashPassword(password);
});

beforeEach(() => {
  db = openDatabase(":memory:");
  db.prepare(`
    INSERT INTO accounts (id, username, password_hash, display_name, role, price_level)
    VALUES (2, 'garage-a', ?, 'Garage A', 'garage', 'Bronze')
  `).run(garageHash);
});

afterEach(() => {
  db.close();
});

describe("verifyCredentials", () => {
  it("returns exactly the same error for a wrong password and an unknown username", async () => {
    const wrongPassword = await verifyCredentials(db, "garage-a", "Wrong password");
    const unknownUser = await verifyCredentials(db, "no-such-garage", password);

    expect(wrongPassword).toStrictEqual(failure);
    expect(unknownUser).toStrictEqual(wrongPassword);
  });

  it("returns only the matching account ID and creates no session", async () => {
    expect(await verifyCredentials(db, "garage-a", password)).toEqual({ ok: true, accountId: 2 });
    expect(db.prepare("SELECT COUNT(*) FROM sessions").pluck().get()).toBe(0);
  });

  it("checks the password against the named account only", async () => {
    const staffHash = await hashPassword("Test staff passphrase");
    db.prepare(`
      INSERT INTO accounts (id, username, password_hash, display_name, role)
      VALUES (1, 'staff', ?, 'Parts desk', 'staff')
    `).run(staffHash);

    expect(await verifyCredentials(db, "staff", password)).toEqual(failure);
    expect(await verifyCredentials(db, "staff", "Test staff passphrase"))
      .toEqual({ ok: true, accountId: 1 });
  });

  it("does not trim the password", async () => {
    expect(await verifyCredentials(db, "garage-a", password + " ")).toEqual(failure);
  });

  it("fails closed if the stored password hash is malformed", async () => {
    db.prepare("UPDATE accounts SET password_hash = ?").run("broken");
    expect(await verifyCredentials(db, "garage-a", password)).toEqual(failure);
  });
});

describe("hashPassword", () => {
  it("uses a fresh salt for the same password and keeps the plaintext out of storage", async () => {
    const anotherHash = await hashPassword(password);
    expect(anotherHash).not.toEqual(garageHash);
    expect(garageHash).not.toContain(password);
    expect(anotherHash).not.toContain(password);
  });

  it("rejects an empty password", async () => {
    await expect(hashPassword("")).rejects.toThrow(/password/i);
  });
});
