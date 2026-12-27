import { sameReview } from "./review-token";
import type { Database } from "better-sqlite3";
import { previewImport, type PreviewError } from "./preview-import";

export type ImportSummary = {
  ok: true;
  importId: number;
  added: number;
  updated: number;
  unchanged: number;
  skipped: number;
};

type ImportResult =
  | PreviewError
  | ImportSummary
  | { ok: false; reason: "review-required" | "nothing-to-save" | "save-failed"; error: string };

export function confirmImport(
  db: Database,
  sessionToken: string | undefined,
  csv: string,
  reviewToken: string,
  fileName = "parts.csv",
): ImportResult {
  const save = db.transaction((): ImportResult => {
    // Preview checks staff access again inside the transaction before reading the catalogue.
    const preview = previewImport(db, sessionToken, csv, fileName);
    if (!preview.ok) return preview;
    if (!sameReview(preview.reviewToken, reviewToken)) {
      return {
        ok: false,
        reason: "review-required",
        error: "This preview is out of date. No changes were saved. Review the file again.",
      };
    }

    const { newParts, updates, unchanged, issues } = preview;
    if (!newParts.length && !updates.length) {
      return { ok: false, reason: "nothing-to-save", error: "There are no changes to save." };
    }

    const write = db.prepare(`
      INSERT INTO parts (part_number, description, list_price_cents, stock)
      VALUES (@partNumber, @description, @listPriceCents, @stock)
      ON CONFLICT(part_number) DO UPDATE SET
        description = excluded.description,
        list_price_cents = excluded.list_price_cents,
        stock = excluded.stock
    `);

    const changes = [...newParts, ...updates.map((update) => update.proposed)];
    for (const part of changes) {
      if (write.run(part).changes !== 1) throw new Error("Part was not saved");
    }

    // Use the fresh server comparison. An addition has no prior part to restore.
    const history = db.prepare(`
      INSERT INTO import_history (file_name, imported_by, imported_at, changes)
      VALUES (?, ?, ?, ?)
    `).run(fileName, preview.staffId, Date.now(), JSON.stringify({ newParts, updates }));
    if (history.changes !== 1) throw new Error("Import was not recorded");

    return {
      ok: true,
      importId: Number(history.lastInsertRowid),
      added: newParts.length,
      updated: updates.length,
      unchanged: unchanged.length,
      skipped: issues.length,
    };
  });

  // Lock before rechecking the catalogue. Let SQLite roll back before reporting failure.
  try {
    return save.immediate();
  } catch {
    return {
      ok: false,
      reason: "save-failed",
      error: "The import failed. No changes were saved. Please try again.",
    };
  }
}
