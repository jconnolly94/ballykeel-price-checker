import { afterEach, beforeEach, expect, it } from "vitest";
import { confirmImport } from "../src/server/confirm-import";
import { openDatabase } from "../src/server/database";
import { previewImport } from "../src/server/preview-import";
import { lastImport, reviewUndo, undoImport } from "../src/server/undo-import";
import { seedCatalogue, seedImportSessions } from "./catalogue-fixture";

let db: ReturnType<typeof openDatabase>;
let staff: string;
let garage: string;
const header = "part_number,description,list_price,stock\n";
const csv = header + "BAT-0075,Battery,11.20,6\nFLT-0310,Replacement,10.25,1\nNEW-001,New part,15.00,4";

beforeEach(() => {
  db = openDatabase(":memory:");
  ({ staff, garage } = seedImportSessions(db));
  seedCatalogue(db);
});

afterEach(() => { db.close(); });

function catalogue() {
  return db.prepare<[], { part_number: string; stock: number }>("SELECT * FROM parts ORDER BY part_number").all();
}

function save(file = csv) {
  const preview = previewImport(db, staff, file);
  if (!preview.ok) throw new Error(preview.error);
  const receipt = confirmImport(db, staff, file, preview.reviewToken);
  if (!receipt.ok) throw new Error(receipt.error);
  const latest = lastImport(db, staff);
  if (!latest.ok || !latest.last) throw new Error("Missing import");
  expect(receipt.importId).toBe(latest.last.id);
  const review = reviewUndo(db, staff, receipt.importId);
  if (!review.ok) throw new Error(review.error);
  return { id: latest.last.id, token: review.reviewToken };
}

it("previews the complete reversal without writes, then restores only affected parts and logs the actor", () => {
  expect(lastImport(db, staff)).toEqual({ ok: true, last: null });
  const before = catalogue();
  const { id, token } = save();
  const writes = db.prepare("SELECT total_changes()").pluck();
  const count = writes.get();
  expect(lastImport(db, staff)).toMatchObject({
    ok: true, last: { id, fileName: "parts.csv", staffName: "Parts desk", added: 1, updated: 2 },
  });
  expect(reviewUndo(db, staff, id)).toMatchObject({
    ok: true,
    restore: [
      { current: { listPriceCents: 1120 }, proposed: { listPriceCents: 10800, stock: 8 } },
      { current: { description: "Replacement" }, proposed: { description: "Oil filter VW 1.6 TDI" } },
    ],
    remove: [{ partNumber: "NEW-001" }],
  });
  expect(writes.get()).toBe(count);

  db.exec("UPDATE accounts SET price_level = 'Gold' WHERE id = 2");
  const accounts = db.prepare("SELECT * FROM accounts").all();
  const sessions = db.prepare("SELECT * FROM sessions").all();
  db.exec("UPDATE parts SET stock = 9 WHERE part_number = 'OLD-0001'");
  expect(undoImport(db, staff, id, token)).toEqual({ ok: true, restored: 2, removed: 1 });
  expect(catalogue()).toEqual(before.map(part =>
    part.part_number === "OLD-0001" ? { ...part, stock: 9 } : part
  ));
  expect(db.prepare("SELECT * FROM accounts").all()).toEqual(accounts);
  expect(db.prepare("SELECT * FROM sessions").all()).toEqual(sessions);
  expect(db.prepare("SELECT undone_by, undone_at FROM import_history").get())
    .toEqual({ undone_by: 1, undone_at: expect.any(Number) });
});

it("returns no feature names or history to a garage, even with a real staff review", () => {
  const { id, token } = save();
  const before = catalogue();
  const denied = { ok: false, reason: "forbidden", error: "Access denied." };
  expect(lastImport(db, garage)).toStrictEqual(denied);
  expect(reviewUndo(db, garage, id)).toStrictEqual(denied);
  expect(undoImport(db, garage, id, token)).toStrictEqual(denied);
  db.exec("UPDATE sessions SET expires_at = 0");
  expect(undoImport(db, staff, id, token)).toMatchObject({ ok: false, reason: "sign-in-required" });
  expect(catalogue()).toEqual(before);
});

it("never silently undoes another import, allows no replay and never reopens an older import", () => {
  const first = save();
  const second = save(header + "OTHER,Clamp,5,0");
  const before = catalogue();
  expect(undoImport(db, staff, first.id, first.token).ok).toBe(false);
  expect(undoImport(db, staff, second.id, first.token).ok).toBe(false);
  expect(undoImport(db, staff, second.id, "").ok).toBe(false);
  expect(catalogue()).toEqual(before);
  expect(undoImport(db, staff, second.id, second.token).ok).toBe(true);
  expect(undoImport(db, staff, second.id, second.token).ok).toBe(false);
  expect(lastImport(db, staff)).toEqual({ ok: true, last: null });
  expect(reviewUndo(db, staff, first.id).ok).toBe(false);
  expect(undoImport(db, staff, first.id, first.token).ok).toBe(false);
  expect(db.prepare("SELECT stock FROM parts WHERE part_number = 'NEW-001'").pluck().get()).toBe(4);
});

it("invalidates old upload previews even after an undo restores the exact original catalogue", () => {
  const original = previewImport(db, staff, csv);
  if (!original.ok) throw new Error(original.error);
  const { id, token } = save();
  expect(undoImport(db, staff, id, token).ok).toBe(true);
  expect(confirmImport(db, staff, csv, original.reviewToken)).toMatchObject({
    ok: false, reason: "review-required",
  });
});

it.each([
  "UPDATE parts SET stock = 5 WHERE part_number = 'BAT-0075'",
  "UPDATE parts SET description = 'Changed' WHERE part_number = 'FLT-0310'",
  "UPDATE parts SET list_price_cents = 1 WHERE part_number = 'NEW-001'",
  "DELETE FROM parts WHERE part_number = 'BAT-0075'",
])("blocks the whole undo if an affected part changes after review, including %s", (edit) => {
  const { id, token } = save();
  db.exec(edit);
  const before = catalogue();
  expect(reviewUndo(db, staff, id)).toMatchObject({ ok: false, reason: "changed" });
  expect(undoImport(db, staff, id, token)).toMatchObject({ ok: false, reason: "changed" });
  expect(catalogue()).toEqual(before);
  expect(db.prepare("SELECT undone_at FROM import_history").pluck().get()).toBeNull();
});

it.each(["BEFORE DELETE ON parts", "BEFORE UPDATE ON import_history"])(
  "rolls back both catalogue and history on failure %s", (event) => {
    const { id, token } = save();
    const before = catalogue();
    db.exec(`
      CREATE TEMP TRIGGER fail_undo ${event}
      WHEN (SELECT stock FROM parts WHERE part_number = 'BAT-0075') = 8
      BEGIN SELECT RAISE(ABORT, 'Failure after restoring the battery'); END;
    `);
    expect(undoImport(db, staff, id, token)).toMatchObject({ ok: false, reason: "undo-failed" });
    expect(catalogue()).toEqual(before);
    expect(db.prepare("SELECT undone_at FROM import_history").pluck().get()).toBeNull();
    expect(db.inTransaction).toBe(false);
  },
);
