import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { confirmImport } from "../src/server/confirm-import";
import { openDatabase } from "../src/server/database";
import { previewImport } from "../src/server/preview-import";
import { sample, seedCatalogue, seedImportSessions } from "./catalogue-fixture";

let db: ReturnType<typeof openDatabase>;
let staff: string;

beforeEach(() => {
  db = openDatabase(":memory:");
  staff = seedImportSessions(db).staff;
  seedCatalogue(db);
});

afterEach(() => {
  db.close();
});

function review(csv: string) {
  const preview = previewImport(db, staff, csv);
  if (!preview.ok) throw new Error(preview.error);
  return preview;
}

function catalogue() {
  return db.prepare("SELECT * FROM parts ORDER BY part_number").all();
}

describe("confirmImport", () => {
  it("writes only reviewed additions and updates, leaving all other parts untouched", () => {
    const preview = review(sample);
    const writes = db.prepare("SELECT total_changes()").pluck();
    const before = Number(writes.get());

    expect(confirmImport(db, staff, sample, preview.reviewToken)).toEqual({
      ok: true, importId: 1, added: 1, updated: 2, unchanged: 1, skipped: 2,
    });
    expect(Number(writes.get()) - before).toBe(4); // Three parts and their single history entry.
    const saved = db.prepare("SELECT part_number, list_price_cents, stock FROM parts ORDER BY part_number");
    expect(saved.raw().all()).toEqual([
      ["BAT-0075", 11200, 6],
      ["BRK-1042", 4900, 22], // conflicting prices
      ["CLT-5531", 26500, 3], // unchanged
      ["EXH-7710", 650, 15], // missing price
      ["FLT-0310", 995, 140],
      ["OLD-0001", 900, 2], // absent from the file
      ["WPR-2400", 1420, 0],
    ]);
  });

  it("records who saved the file, when and only the changes that were applied", () => {
    const start = Date.now();
    const preview = previewImport(db, staff, sample, "delivery.csv");
    if (!preview.ok) throw new Error(preview.error);
    const history = db.prepare("SELECT * FROM import_history");
    expect(history.all()).toEqual([]);
    expect(confirmImport(db, staff, sample, preview.reviewToken, "other.csv")).toMatchObject({
      ok: false, reason: "review-required",
    });
    expect(history.all()).toEqual([]);

    expect(confirmImport(db, staff, sample, preview.reviewToken, "delivery.csv").ok).toBe(true);
    expect(history.all()).toEqual([expect.objectContaining({
      file_name: "delivery.csv", imported_by: 1, undone_by: null, undone_at: null,
    })]);
    const entry = history.get() as { imported_at: number; changes: string };
    expect(entry.imported_at).toBeGreaterThanOrEqual(start);
    expect(entry.imported_at).toBeLessThanOrEqual(Date.now());
    expect(JSON.parse(entry.changes)).toEqual({ newParts: preview.newParts, updates: preview.updates });
  });

  it("rolls back catalogue changes if the history cannot be written", () => {
    const before = catalogue();
    db.exec(`
      CREATE TEMP TRIGGER fail_history BEFORE INSERT ON import_history
      BEGIN SELECT RAISE(ABORT, 'Could not save history'); END;
    `);
    expect(confirmImport(db, staff, sample, review(sample).reviewToken)).toMatchObject({
      ok: false, reason: "save-failed",
    });
    expect(catalogue()).toEqual(before);
    expect(db.prepare("SELECT * FROM import_history").all()).toEqual([]);
  });

  it("flags zero prices for review and saves them on confirmation, while skipping missing prices", () => {
    const csv = [
      "part_number,description,list_price,stock",
      "FLT-0310,Oil filter VW 1.6 TDI,0.00,140",
      "A,Sample,0,1",
      "EXH-7710,Exhaust clamp 50mm,,0",
      "WPR-2400,Wiper blade 24 inch,14.20,0",
    ].join("\n");
    const before = catalogue();
    const preview = review(csv);

    expect(preview.zeroPricePartNumbers).toEqual(["FLT-0310", "A"]);
    expect(preview.issues).toMatchObject([{ partNumber: "EXH-7710" }]);
    expect(catalogue()).toEqual(before);
    expect(confirmImport(db, staff, csv, preview.reviewToken)).toEqual({
      ok: true, importId: 1, added: 2, updated: 1, unchanged: 0, skipped: 1,
    });

    const saved = db.prepare("SELECT list_price_cents, stock FROM parts WHERE part_number = ?").raw();
    expect(saved.get("FLT-0310")).toEqual([0, 140]);
    expect(saved.get("A")).toEqual([0, 1]);
    expect(saved.get("EXH-7710")).toEqual([650, 15]);
    expect(saved.get("WPR-2400")).toEqual([1420, 0]);
    expect(review(csv).zeroPricePartNumbers).toEqual(["FLT-0310", "A"]);
  });

  it("rejects a different file even when the new price is valid", () => {
    const preview = review(sample);
    const before = catalogue();
    const changed = sample.replace("9.95", "1.95");
    expect(confirmImport(db, staff, changed, preview.reviewToken)).toMatchObject({
      ok: false, reason: "review-required",
    });
    expect(catalogue()).toEqual(before);
  });

  it.each(["FLT-0310", "OLD-0001"])("requires a fresh review after %s changes", (number) => {
    const preview = review(sample);
    db.prepare("UPDATE parts SET stock = stock + 1 WHERE part_number = ?").run(number);
    const afterOtherEdit = catalogue();

    const result = confirmImport(db, staff, sample, preview.reviewToken);
    expect(result).toMatchObject({
      ok: false, reason: "review-required", error: expect.stringMatching(/review/i),
    });
    expect(catalogue()).toEqual(afterOtherEdit);
  });

  it("rolls back the first write if SQLite rejects the next one", () => {
    const preview = review(sample);
    const before = catalogue();
    const writes = db.prepare("SELECT total_changes()").pluck();
    const writesBefore = Number(writes.get());

    // Fail only after the new wiper is visible inside this transaction.
    db.exec(`
      CREATE TEMP TRIGGER fail_filter BEFORE UPDATE ON parts
      WHEN NEW.part_number = 'FLT-0310'
        AND EXISTS (SELECT 1 FROM parts WHERE part_number = 'WPR-2400')
      BEGIN
        SELECT RAISE(ABORT, 'Test failure after adding the wiper');
      END;
    `);

    const result = confirmImport(db, staff, sample, preview.reviewToken);
    expect(result).toMatchObject({
      ok: false, reason: "save-failed", error: expect.stringMatching(/no changes were saved/i),
    });
    // total_changes includes successful writes even when they are later rolled back.
    expect(Number(writes.get()) - writesBefore).toBe(1);
    expect(db.inTransaction).toBe(false);
    expect(db.prepare("SELECT * FROM import_history").all()).toEqual([]);
    expect(catalogue()).toEqual(before);
  });

  it("saves the valid parts on both sides of an issue shown at preview", () => {
    const csv = [
      "part_number,description,list_price,stock",
      "A,Mirror,35.00,10",
      "EXH-7710,Exhaust clamp 50mm,,15",
      "B,Switch,3.00,8",
    ].join("\n");
    const preview = review(csv);
    expect(preview.issues).toMatchObject([{ partNumber: "EXH-7710" }]);
    expect(confirmImport(db, staff, csv, preview.reviewToken)).toMatchObject({
      ok: true, added: 2, skipped: 1,
    });
    const saved = db.prepare("SELECT part_number FROM parts WHERE part_number IN ('A','B') ORDER BY part_number");
    expect(saved.pluck().all()).toEqual(["A", "B"]);
  });

  it("requires a review before saving, even for an otherwise valid file", () => {
    const before = catalogue();
    expect(confirmImport(db, staff, sample, "")).toMatchObject({
      ok: false, reason: "review-required",
    });
    expect(catalogue()).toEqual(before);
  });

  it("prevents a second submit and reports no work on a fresh unchanged preview", () => {
    const preview = review(sample);
    expect(confirmImport(db, staff, sample, preview.reviewToken).ok).toBe(true);
    const afterSave = catalogue();
    expect(confirmImport(db, staff, sample, preview.reviewToken)).toMatchObject({
      ok: false, reason: "review-required",
    });
    expect(confirmImport(db, staff, sample, review(sample).reviewToken)).toMatchObject({
      ok: false, reason: "nothing-to-save",
    });
    expect(catalogue()).toEqual(afterSave);
  });

  it("rolls back both the wiper insert and filter update if the battery write is silently skipped", () => {
    const preview = review(sample);
    const before = catalogue();
    const writes = db.prepare("SELECT total_changes()").pluck();
    const writesBefore = Number(writes.get());

    db.exec(`
      CREATE TEMP TRIGGER skip_battery BEFORE UPDATE ON parts
      WHEN NEW.part_number = 'BAT-0075'
      BEGIN
        SELECT RAISE(IGNORE);
      END;
    `);

    expect(confirmImport(db, staff, sample, preview.reviewToken)).toMatchObject({
      ok: false, reason: "save-failed",
    });
    expect(Number(writes.get()) - writesBefore).toBe(2);
    expect(catalogue()).toEqual(before);
  });
});
