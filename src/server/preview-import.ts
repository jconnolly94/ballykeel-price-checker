import { createHmac, randomBytes } from "node:crypto";
import type { Database } from "better-sqlite3";
import { parsePartsCsv, type Part, type PartIssue } from "./parse-parts";

// This local app runs in one process. Restarting it requires a fresh preview.
const reviewKey = randomBytes(32);

export type ImportPreview = {
  ok: true;
  reviewToken: string;
  newParts: Part[];
  updates: { current: Part; proposed: Part }[];
  unchanged: Part[];
  issues: PartIssue[];
};

export function previewImport(db: Database, csv: string): ImportPreview | { ok: false; error: string } {
  const parsed = parsePartsCsv(csv);
  if (!parsed.ok) return parsed;

  // One snapshot for both the comparison and the review token, in a stable order.
  const catalogue = db.prepare<[], Part>(`
    SELECT part_number AS partNumber, description, list_price_cents AS listPriceCents, stock
    FROM parts ORDER BY part_number
  `).all();
  const reviewToken = createHmac("sha256", reviewKey)
    .update(JSON.stringify([csv, catalogue]))
    .digest("hex");

  const byNumber = new Map(catalogue.map((part) => [part.partNumber, part]));
  const newParts: Part[] = [];
  const updates: ImportPreview["updates"] = [];
  const unchanged: Part[] = [];

  for (const proposed of parsed.parts) {
    const current = byNumber.get(proposed.partNumber);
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

  return { ok: true, reviewToken, newParts, updates, unchanged, issues: parsed.issues };
}
