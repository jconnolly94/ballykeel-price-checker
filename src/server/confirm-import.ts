import { timingSafeEqual } from "node:crypto";
import type { Database } from "better-sqlite3";
import { previewImport } from "./preview-import";

type ImportResult =
  | { ok: true; added: number; updated: number; unchanged: number; skipped: number }
  | { ok: false; reason: "review-required" | "nothing-to-save" | "save-failed"; error: string };

function sameReview(expected: string, submitted: string) {
  const a = Buffer.from(expected);
  const b = Buffer.from(submitted);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function confirmImport(db: Database, csv: string, reviewToken: string): ImportResult {
  const save = db.transaction((): ImportResult => {
    // Rebuild the changes from the CSV. Never apply a list of edits sent by the browser.
    const preview = previewImport(db, csv);
    if (!preview.ok || !sameReview(preview.reviewToken, reviewToken)) {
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
    return {
      ok: true,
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
