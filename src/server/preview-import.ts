import type { Database } from "better-sqlite3";
import { parsePartsCsv, type Part, type PartIssue } from "./parse-parts";

export type ImportPreview = {
  ok: true;
  newParts: Part[];
  updates: { current: Part; proposed: Part }[];
  unchanged: Part[];
  issues: PartIssue[];
};

export function previewImport(db: Database, csv: string): ImportPreview | { ok: false; error: string } {
  const parsed = parsePartsCsv(csv);
  if (!parsed.ok) return parsed;

  const findPart = db.prepare<[string], Part>(`
    SELECT part_number AS partNumber, description, list_price_cents AS listPriceCents, stock
    FROM parts WHERE part_number = ?
  `);

  // A read transaction gives all comparisons the same view of the catalogue.
  const compare = db.transaction((): ImportPreview => {
    const newParts: Part[] = [];
    const updates: ImportPreview["updates"] = [];
    const unchanged: Part[] = [];

    for (const proposed of parsed.parts) {
      const current = findPart.get(proposed.partNumber);
      if (!current) {
        newParts.push(proposed);
      } else if (
        current.listPriceCents !== proposed.listPriceCents ||
        current.stock !== proposed.stock ||
        current.description !== proposed.description
      ) {
        updates.push({ current, proposed });
      } else {
        unchanged.push(proposed);
      }
    }

    return { ok: true, newParts, updates, unchanged, issues: parsed.issues };
  });

  return compare();
}
