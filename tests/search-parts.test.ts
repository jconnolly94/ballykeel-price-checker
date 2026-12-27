import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hashPassword } from "../src/server/credentials";
import { openDatabase } from "../src/server/database";
import { searchParts } from "../src/server/search-parts";
import { signIn, signOut } from "../src/server/sessions";
import { seedImportSessions } from "./catalogue-fixture";

let db: ReturnType<typeof openDatabase>;
let staff: string;
let bronze: string;

beforeEach(() => {
  db = openDatabase(":memory:");
  ({ staff, garage: bronze } = seedImportSessions(db));
  db.exec(`
    INSERT INTO parts (part_number, description, list_price_cents, stock) VALUES
      ('FLT-0310', 'Oil filter VW 1.6 TDI', 995, 140),
      ('WPR-2400', 'Wiper blade 24 inch', 1420, 0)
  `);
});

afterEach(() => {
  db.close();
});

function oilFilter(priceCents: number) {
  return {
    ok: true,
    parts: [{ partNumber: "FLT-0310", description: "Oil filter VW 1.6 TDI", priceCents, inStock: true }],
    hasMore: false,
  };
}

describe("garage price lookup", () => {
  it("keeps a Bronze request on Bronze even when it names the Gold account and level", async () => {
    db.prepare("UPDATE accounts SET password_hash = ? WHERE id = 2").run(await hashPassword("Garage A"));
    db.prepare(`
      INSERT INTO accounts (id, username, password_hash, display_name, role, price_level)
      VALUES (3, 'garage-b', ?, 'Garage B', 'garage', 'Gold')
    `).run(await hashPassword("Garage B"));
    const a = await signIn(db, "garage", "Garage A");
    const b = await signIn(db, "garage-b", "Garage B");
    if (!a.ok || !b.ok) throw new Error("Garage sign-in failed");

    const query = { q: "FLT-0310" };
    expect(searchParts(db, b.token, query)).toStrictEqual(oilFilter(796));
    expect(searchParts(db, a.token, query)).toStrictEqual(oilFilter(896));
    for (const extra of [
      { garageId: "3" },
      { accountId: "3" },
      { priceLevel: "Gold" },
      { discount: "20" },
      { sessionToken: b.token },
      { garageId: "3", accountId: "3", priceLevel: "Gold", discount: "20" },
    ]) {
      expect(searchParts(db, a.token, { ...query, ...extra })).toStrictEqual(oilFilter(896));
    }
  });

  it("matches accented descriptions and ranks an exact part number first, ignoring case", () => {
    db.exec(`
      INSERT INTO parts VALUES ('A-123', 'Citroën mirror for RÉ-01', 1000, 3);
      INSERT INTO parts VALUES ('RÉ-01', 'Citroën mirror', 1200, 0);
    `);
    expect(searchParts(db, bronze, { q: "ROËN" })).toMatchObject({
      parts: [{ partNumber: "A-123" }, { partNumber: "RÉ-01" }],
    });
    expect(searchParts(db, bronze, { q: "ré-01" })).toStrictEqual({
      ok: true, hasMore: false, parts: [
        { partNumber: "RÉ-01", description: "Citroën mirror", priceCents: 1080, inStock: false },
        { partNumber: "A-123", description: "Citroën mirror for RÉ-01", priceCents: 900, inStock: true },
      ],
    });
  });

  it("uses the current level on the next search and rounds the final price once", () => {
    expect(searchParts(db, bronze, { q: "  flt-03 " })).toStrictEqual(oilFilter(896));
    db.exec("UPDATE accounts SET price_level = 'Silver' WHERE id = 2");
    expect(searchParts(db, bronze, { q: "oil FILTER" })).toStrictEqual(oilFilter(846));
  });

  it("shows a matching part even when it is out of stock", () => {
    expect(searchParts(db, bronze, { q: "blade" })).toStrictEqual({
      ok: true,
      parts: [{ partNumber: "WPR-2400", description: "Wiper blade 24 inch", priceCents: 1278, inStock: false }],
      hasMore: false,
    });
  });

  it("treats punctuation literally and avoids listing the catalogue for empty or malformed searches", () => {
    for (const q of ["%", "_", "   ", "no such part", undefined, ["FLT", "WPR"]]) {
      expect(searchParts(db, bronze, { q })).toStrictEqual({ ok: true, parts: [], hasMore: false });
    }
  });

  it("puts the exact part first even when many descriptions match", () => {
    const insert = db.prepare("INSERT INTO parts VALUES (?, 'Fits FLT-0310', 1000, 1)");
    for (let i = 0; i < 50; i++) insert.run("A-" + i);
    const result = searchParts(db, bronze, { q: "flt-0310" });
    if (!result.ok) throw new Error(result.error);
    expect(result.parts).toHaveLength(50);
    expect(result.parts[0].partNumber).toBe("FLT-0310");
    expect(result.hasMore).toBe(true);
  });

  it("cannot use query fields to sign in or revive an invalid session", () => {
    const query = { q: "FLT-0310", sessionToken: bronze, garageId: "2", priceLevel: "Bronze" };
    const denied = { ok: false, reason: "sign-in-required", error: "Please sign in again." };
    expect(searchParts(db, undefined, query)).toStrictEqual(denied);
    expect(searchParts(db, "unknown", query)).toStrictEqual(denied);
    db.exec("UPDATE sessions SET expires_at = 0 WHERE account_id = 2");
    expect(searchParts(db, bronze, query)).toStrictEqual(denied);
    signOut(db, bronze);
    expect(searchParts(db, bronze, query)).toStrictEqual(denied);
  });

  it("requires a garage session even if a staff user supplies a garage ID", () => {
    expect(searchParts(db, staff, { q: "filter", garageId: "2" })).toStrictEqual({
      ok: false, reason: "forbidden", error: "Only garages can look up their prices.",
    });
  });
});
