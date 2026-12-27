import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hashPassword } from "../src/server/credentials";
import { openDatabase } from "../src/server/database";
import { changeGarageLevel, listGarages } from "../src/server/garage-levels";
import { searchParts } from "../src/server/search-parts";
import { signIn, signOut } from "../src/server/sessions";
import { seedImportSessions } from "./catalogue-fixture";

let db: ReturnType<typeof openDatabase>;
let staff: string;
let garage: string;
const upgrade = { garageId: "2", priceLevel: "Gold" };
const forbidden = { ok: false, reason: "forbidden", error: "Only staff can do that." };

beforeEach(() => {
  db = openDatabase(":memory:");
  ({ staff, garage } = seedImportSessions(db));
  db.exec(`
    INSERT INTO accounts (id, username, password_hash, display_name, role, price_level)
    VALUES (3, 'garage-b', 'fixture-hash', 'Garage B', 'garage', 'Silver');
    INSERT INTO parts VALUES ('FLT-0310', 'Oil filter VW 1.6 TDI', 995, 140);
  `);
});

afterEach(() => {
  db.close();
});

function oilFilterPrice(token: string) {
  const result = searchParts(db, token, { q: "FLT-0310" });
  if (!result.ok) throw new Error(result.error);
  return result.parts[0].priceCents;
}

describe("staff management of garage price levels", () => {
  it("denies a garage trying to promote itself even with forged staff fields", () => {
    const writes = db.prepare("SELECT total_changes()").pluck();
    const before = writes.get();
    const forged = { ...upgrade, role: "staff", accountId: "1", sessionToken: staff };

    expect(changeGarageLevel(db, garage, upgrade)).toStrictEqual(forbidden);
    expect(changeGarageLevel(db, garage, forged)).toStrictEqual(forbidden);
    expect(writes.get()).toBe(before);
    expect(db.prepare("SELECT price_level FROM accounts WHERE id = 2").pluck().get()).toBe("Bronze");
    expect(oilFilterPrice(garage)).toBe(896);
  });

  it("never shows the garage list to a garage or lets it change a different garage", () => {
    expect(listGarages(db, garage)).toStrictEqual(forbidden);
    expect(changeGarageLevel(db, garage, { ...upgrade, garageId: "3" })).toStrictEqual(forbidden);
    expect(listGarages(db, staff)).toStrictEqual({
      ok: true,
      garages: [
        { id: 2, displayName: "Garage A", priceLevel: "Bronze" },
        { id: 3, displayName: "Garage B", priceLevel: "Silver" },
      ],
    });
  });

  it("lets staff change just the chosen garage and takes effect on its next search", async () => {
    db.prepare("UPDATE accounts SET password_hash = ? WHERE id = 3").run(await hashPassword("Garage B"));
    const second = await signIn(db, "garage-b", "Garage B");
    if (!second.ok) throw new Error(second.error);

    expect(oilFilterPrice(garage)).toBe(896);
    expect(oilFilterPrice(second.token)).toBe(846);
    expect(changeGarageLevel(db, staff, upgrade)).toStrictEqual({
      ok: true, garage: { id: 2, displayName: "Garage A", priceLevel: "Gold" },
    });
    expect(oilFilterPrice(garage)).toBe(796);
    expect(oilFilterPrice(second.token)).toBe(846);
  });

  it("rechecks the session at save time even after staff have viewed the list", () => {
    expect(listGarages(db, staff).ok).toBe(true);
    db.exec("UPDATE sessions SET expires_at = 0 WHERE account_id = 1");
    const denied = { ok: false, reason: "sign-in-required", error: "Please sign in again." };
    expect(changeGarageLevel(db, staff, upgrade)).toStrictEqual(denied);
    signOut(db, staff);
    for (const token of [staff, undefined, "unknown"]) {
      expect(listGarages(db, token)).toStrictEqual(denied);
      expect(changeGarageLevel(db, token, upgrade)).toStrictEqual(denied);
    }
    expect(oilFilterPrice(garage)).toBe(896);
  });

  it("rejects malformed targets and unsupported levels without any writes", () => {
    const writes = db.prepare("SELECT total_changes()").pluck();
    const before = writes.get();
    for (const input of [
      null, {}, { ...upgrade, priceLevel: "Platinum" }, { ...upgrade, priceLevel: null },
      { ...upgrade, garageId: "2.5" }, { ...upgrade, garageId: ["2"] }, { ...upgrade, garageId: "2abc" },
    ]) {
      expect(changeGarageLevel(db, staff, input)).toMatchObject({ ok: false, reason: "invalid-change" });
    }
    expect(writes.get()).toBe(before);
  });

  it("can only target a garage, even with a valid staff session", () => {
    for (const garageId of ["1", "99"]) {
      expect(changeGarageLevel(db, staff, { ...upgrade, garageId })).toMatchObject({
        ok: false, reason: "garage-not-found",
      });
    }
    expect(listGarages(db, staff).ok).toBe(true);
    expect(oilFilterPrice(garage)).toBe(896);
  });
});
