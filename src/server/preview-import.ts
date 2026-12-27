import { signReview } from "./review-token";
import type { Database } from "better-sqlite3";
import { requireStaff, type AccessDenied } from "./permissions";
import { parsePartsCsv, type Part, type PartIssue } from "./parse-parts";

export type ImportPreview = {
  ok: true;
  staffId: number;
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
  fileName = "parts.csv",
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
  // Even if undo restores identical values, a preview from before that import is stale.
  const latest = db.prepare("SELECT id, undone_at FROM import_history ORDER BY id DESC LIMIT 1").get();
  const reviewToken = signReview("import", sessionToken, fileName, csv, catalogue, latest);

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

  return { ok: true, staffId: access.staffId, reviewToken, newParts, updates, unchanged, zeroPricePartNumbers, issues };
}
