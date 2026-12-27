import { createHmac, randomBytes } from "node:crypto";
import type { Database } from "better-sqlite3";
import { requireStaff, type AccessDenied } from "./permissions";
import { parsePartsCsv, type Part, type PartIssue } from "./parse-parts";

// This local app runs in one process. Restarting it requires a fresh preview.
const reviewKey = randomBytes(32);

export type ImportPreview = {
  ok: true;
  reviewToken: string;
  newParts: Part[];
  updates: { current: Part; proposed: Part }[];
  unchanged: Part[];
  zeroPricePartNumbers: string[];
  issues: (PartIssue & { stockWarning?: string })[];
};

export type PreviewError = AccessDenied | { ok: false; reason: "invalid-file"; error: string };

export function previewImport(
  db: Database,
  sessionToken: string | undefined,
  csv: string,
): ImportPreview | PreviewError {
  const access = requireStaff(db, sessionToken);
  if (!access.ok) return access;

  const parsed = parsePartsCsv(csv);
  if (!parsed.ok) return { ...parsed, reason: "invalid-file" };

  // One snapshot for both the comparison and the review token, in a stable order.
  const catalogue = db.prepare<[], Part>(`
    SELECT part_number AS partNumber, description, list_price_cents AS listPriceCents, stock
    FROM parts ORDER BY part_number
  `).all();
  const reviewToken = createHmac("sha256", reviewKey)
    .update(JSON.stringify([sessionToken, csv, catalogue]))
    .digest("hex");

  const byNumber = new Map(catalogue.map((part) => [part.partNumber, part]));
  const newParts: Part[] = [];
  const updates: ImportPreview["updates"] = [];
  const unchanged: Part[] = [];
  const zeroPricePartNumbers: string[] = [];

  for (const proposed of parsed.parts) {
    // A zero price needs a warning but remains eligible for confirmation.
    if (proposed.listPriceCents === 0) zeroPricePartNumbers.push(proposed.partNumber);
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

  const issues = parsed.issues.map((issue) => {
    const current = issue.partNumber && byNumber.get(issue.partNumber);
    if (!current || issue.submittedStock === undefined || issue.submittedStock === current.stock) return issue;

    const availability = current.stock > 0 ? "In stock" : "Out of stock";
    const stockWarning = `The spreadsheet shows ${issue.submittedStock} in stock. ` +
      `The catalogue will keep ${current.stock} at €${(current.listPriceCents / 100).toFixed(2)}. ` +
      `Garages will still see “${availability}”.`;
    return { ...issue, stockWarning };
  });

  return { ok: true, reviewToken, newParts, updates, unchanged, zeroPricePartNumbers, issues };
}
