import { readFileSync } from "node:fs";
import type { Database } from "better-sqlite3";

export const sample = readFileSync("examples/parts.csv", "utf8");

export function seedCatalogue(db: Database) {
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
