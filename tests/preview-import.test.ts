import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { confirmImport } from "../src/server/confirm-import";
import { searchParts } from "../src/server/search-parts";
import { openDatabase } from "../src/server/database";
import { previewImport } from "../src/server/preview-import";
import { sample, seedCatalogue, seedImportSessions } from "./catalogue-fixture";

const header = "part_number,description,list_price,stock";
let db: ReturnType<typeof openDatabase>;
let staff: string;
let garage: string;

beforeEach(() => {
  db = openDatabase(":memory:");
  ({ staff, garage } = seedImportSessions(db));
});

afterEach(() => {
  db.close();
});

describe("previewImport", () => {
  it("previews additions and updates without making any database changes", () => {
    seedCatalogue(db);
    const catalogue = db.prepare("SELECT * FROM parts ORDER BY part_number");
    const writes = db.prepare("SELECT total_changes()").pluck();
    const before = catalogue.all();
    const writesBefore = writes.get();

    const preview = previewImport(db, staff, sample);

    expect(preview).toMatchObject({
      ok: true,
      newParts: [{ partNumber: "WPR-2400", stock: 0 }],
      updates: [
        { current: { listPriceCents: 1050 }, proposed: { listPriceCents: 995 } },
        { current: { listPriceCents: 10800, stock: 8 }, proposed: { listPriceCents: 11200, stock: 6 } },
      ],
      unchanged: [{ partNumber: "CLT-5531" }],
      issues: [{ partNumber: "BRK-1042" }, { partNumber: "EXH-7710" }],
    });
    expect(catalogue.all()).toEqual(before);
    expect(writes.get()).toBe(writesBefore);
  });

  it("shows all valid parts as new on an empty catalogue", () => {
    const preview = previewImport(db, staff, sample);
    if (!preview.ok) throw new Error(preview.error);
    expect(preview.newParts).toHaveLength(4);
    expect(preview.issues).toHaveLength(2);
    expect(preview.updates).toEqual([]);
    expect(preview.unchanged).toEqual([]);
  });

  it("recognises stock-only and description-only changes at the same price", () => {
    seedCatalogue(db);
    const csv = [
      header,
      "FLT-0310,Oil filter VW 1.6 TDI,10.50,0",
      "BAT-0075,Updated battery description,108.00,8",
    ].join("\n");

    expect(previewImport(db, staff, csv)).toMatchObject({
      ok: true,
      updates: [
        { current: { stock: 140 }, proposed: { stock: 0, listPriceCents: 1050 } },
        { proposed: { description: "Updated battery description", listPriceCents: 10800 } },
      ],
      unchanged: [],
    });
  });

  it("warns that skipped stock stays at 15 and the garage still sees the part in stock", () => {
    seedCatalogue(db);
    const csv = [header, "EXH-7710,Exhaust clamp 50mm,,0", "WPR-2400,Wiper blade,14.20,0"].join("\n");
    const preview = previewImport(db, staff, csv);
    if (!preview.ok) throw new Error(preview.error);
    expect(preview.issues).toMatchObject([{
      partNumber: "EXH-7710",
      message: "Add the missing list price.",
      stockWarning: "The spreadsheet shows 0 in stock. The catalogue will keep 15 at €6.50. Garages will still see “In stock”.",
    }]);

    expect(confirmImport(db, staff, csv, preview.reviewToken)).toMatchObject({ ok: true, added: 1, skipped: 1 });
    expect(db.prepare("SELECT stock FROM parts WHERE part_number = 'EXH-7710'").pluck().get()).toBe(15);
    expect(searchParts(db, garage, { q: "EXH-7710" })).toMatchObject({
      ok: true, parts: [{ priceCents: 585, inStock: true }],
    });
  });

  it("also warns when a skipped delivery leaves a part out of stock", () => {
    seedCatalogue(db);
    db.exec("UPDATE parts SET stock = 0 WHERE part_number = 'EXH-7710'");
    const csv = [header, "EXH-7710,Exhaust clamp 50mm,,15"].join("\n");
    expect(previewImport(db, staff, csv)).toMatchObject({
      ok: true, issues: [{ stockWarning: expect.stringContaining("Garages will still see “Out of stock”") }],
    });
  });

  it("avoids a comparison when stock is unchanged, unknown, ambiguous or new", () => {
    seedCatalogue(db);
    const csv = [
      header, "EXH-7710,Clamp,,15", "FLT-0310,Filter,,bad", "BAT-0075,Battery,0",
      "BRK-1042,Pads,15,0", "BRK-1042,Pads,20,1", "NEW,Spring,,2",
    ].join("\n");
    const preview = previewImport(db, staff, csv);
    if (!preview.ok) throw new Error(preview.error);
    expect(preview.issues).toHaveLength(5);
    for (const issue of preview.issues) expect(issue.stockWarning).toBeUndefined();
  });

  it("has nothing to save when all parts are unchanged or invalid", () => {
    seedCatalogue(db);
    const csv = [header, "FLT-0310,Oil filter VW 1.6 TDI,10.50,140", "X,Clamp,,8"].join("\n");
    expect(previewImport(db, staff, csv)).toMatchObject({
      ok: true, newParts: [], updates: [],
      unchanged: [{ partNumber: "FLT-0310" }], issues: [{ partNumber: "X" }],
    });
  });

  it("returns a file error instead of a partial preview for an unreadable CSV", () => {
    const csv = [header, "A,Filter,9.95,140", 'B,"Unclosed description,5.00,10'].join("\n");
    expect(previewImport(db, staff, csv)).toEqual({ ok: false, reason: "invalid-file", error: expect.any(String) });
  });
});
