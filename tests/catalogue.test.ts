import { afterEach, beforeEach, expect, it } from "vitest";
import { listCatalogue } from "../src/server/catalogue";
import { openDatabase } from "../src/server/database";
import { seedImportSessions } from "./catalogue-fixture";

let db: ReturnType<typeof openDatabase>;
let staff: string;
let garage: string;

beforeEach(() => {
  db = openDatabase(":memory:");
  ({ staff, garage } = seedImportSessions(db));
});

afterEach(() => { db.close(); });

function seed() {
  const insert = db.prepare("INSERT INTO parts VALUES (?, ?, ?, ?)");
  for (let i = 23; i > 0; i--) {
    insert.run("FLT-" + String(i).padStart(2, "0"), i <= 12 ? "Oil filter" : "Air filter", 995, i);
  }
  insert.run("BAT-01", "Citroën battery", 11200, 0);
}

it("returns only a generic denial to a garage, even with forged staff parameters", () => {
  seed();
  expect(listCatalogue(db, garage, { q: "BAT", role: "staff", accountId: 1 })).toStrictEqual({
    ok: false, reason: "forbidden", error: "Access denied.",
  });
  expect(listCatalogue(db, undefined, {})).toMatchObject({ ok: false, reason: "sign-in-required" });
  db.exec("UPDATE sessions SET expires_at = 0");
  expect(listCatalogue(db, staff, {})).toMatchObject({ ok: false, reason: "sign-in-required" });
});

it("reads the live catalogue in part-number order, ten at a time, without writing", () => {
  expect(listCatalogue(db, staff, {})).toMatchObject({ ok: true, parts: [], total: 0 });
  seed();
  const writes = db.prepare("SELECT total_changes()").pluck();
  const before = writes.get();
  const result = listCatalogue(db, staff, {});
  if (!result.ok) throw new Error(result.error);
  expect(result.total).toBe(24);
  expect(result.parts).toHaveLength(10);
  expect(result.parts[0]).toEqual({
    partNumber: "BAT-01", description: "Citroën battery", listPriceCents: 11200, stock: 0,
  });
  expect(result.parts[9].partNumber).toBe("FLT-09");
  const second = listCatalogue(db, staff, { page: "2" });
  if (!second.ok) throw new Error(second.error);
  expect(second.parts).toHaveLength(10);
  expect(second.parts[0].partNumber).toBe("FLT-10");
  expect(listCatalogue(db, staff, { page: "999" })).toMatchObject({
    page: 3, parts: ["FLT-20", "FLT-21", "FLT-22", "FLT-23"].map(partNumber => ({ partNumber })),
  });
  expect(listCatalogue(db, staff, { page: "-1" })).toMatchObject({ page: 1 });
  expect(writes.get()).toBe(before);
});

it("matches literal partial numbers or descriptions case-insensitively before pagination", () => {
  seed();
  expect(listCatalogue(db, staff, { q: "  t-23 " })).toMatchObject({ parts: [{ partNumber: "FLT-23" }] });
  expect(listCatalogue(db, staff, { q: "ROËN" })).toMatchObject({ parts: [{ partNumber: "BAT-01" }] });
  expect(listCatalogue(db, staff, { q: "oIL f", page: "2" })).toMatchObject({
    total: 12, parts: [{ partNumber: "FLT-11" }, { partNumber: "FLT-12" }],
  });
  expect(listCatalogue(db, staff, { q: "%" })).toMatchObject({ parts: [], total: 0 });
});
