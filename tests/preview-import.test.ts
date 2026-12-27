import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "../src/server/database";
import { previewImport } from "../src/server/preview-import";

const sample = readFileSync("examples/parts.csv", "utf8");
const header = "part_number,description,list_price,stock";
let db: ReturnType<typeof openDatabase>;

beforeEach(() => {
  db = openDatabase(":memory:");
});

afterEach(() => {
  db.close();
});

function seedCatalogue() {
  db.exec(`
    INSERT INTO parts (part_number, description, list_price_cents, stock) VALUES
      ('FLT-0310', 'Oil filter VW 1.6 TDI', 1050, 140),
      ('BAT-0075', '075 car battery 12V 60Ah', 10800, 8),
      ('CLT-5531', 'Clutch kit Toyota Corolla 2009-2013', 26500, 3),
      ('BRK-1042', 'Front brake pads Ford Focus 2015-2018', 4900, 22),
      ('EXH-7710', 'Exhaust clamp 50mm', 650, 15),
      ('OLD-0001', 'Part absent from the upload', 900, 2)
  `);
}

describe("previewImport", () => {
  it("previews additions and updates without making any database changes", () => {
    seedCatalogue();
    const catalogue = db.prepare("SELECT * FROM parts ORDER BY part_number");
    const writes = db.prepare("SELECT total_changes()").pluck();
    const before = catalogue.all();
    const writesBefore = writes.get();

    const preview = previewImport(db, sample);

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
    const preview = previewImport(db, sample);
    if (!preview.ok) throw new Error(preview.error);
    expect(preview.newParts).toHaveLength(4);
    expect(preview.issues).toHaveLength(2);
    expect(preview.updates).toEqual([]);
    expect(preview.unchanged).toEqual([]);
  });

  it("recognises stock-only and description-only changes at the same price", () => {
    seedCatalogue();
    const csv = [
      header,
      "FLT-0310,Oil filter VW 1.6 TDI,10.50,0",
      "BAT-0075,Updated battery description,108.00,8",
    ].join("\n");

    expect(previewImport(db, csv)).toMatchObject({
      ok: true,
      updates: [
        { current: { stock: 140 }, proposed: { stock: 0, listPriceCents: 1050 } },
        { proposed: { description: "Updated battery description", listPriceCents: 10800 } },
      ],
      unchanged: [],
    });
  });

  it("has nothing to save when all parts are unchanged or invalid", () => {
    seedCatalogue();
    const csv = [header, "FLT-0310,Oil filter VW 1.6 TDI,10.50,140", "X,Clamp,,8"].join("\n");
    expect(previewImport(db, csv)).toMatchObject({
      ok: true, newParts: [], updates: [],
      unchanged: [{ partNumber: "FLT-0310" }], issues: [{ partNumber: "X" }],
    });
  });

  it("returns a file error instead of a partial preview for an unreadable CSV", () => {
    const csv = [header, "A,Filter,9.95,140", 'B,"Unclosed description,5.00,10'].join("\n");
    expect(previewImport(db, csv)).toEqual({ ok: false, error: expect.any(String) });
  });
});
