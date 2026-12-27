import type { Database } from "better-sqlite3";
import { requireStaff } from "./permissions";
import type { ImportPreview } from "./preview-import";
import { sameReview, signReview } from "./review-token";

export type LastImport = {
  id: number;
  fileName: string;
  staffName: string;
  importedAt: number;
  added: number;
  updated: number;
};

type Changes = Pick<ImportPreview, "updates" | "newParts">;

export function lastImport(db: Database, session: string | undefined) {
  const access = requireStaff(db, session);
  if (!access.ok) return access;

  // Find the latest entry first. Undoing it must never make an earlier one eligible.
  const last = db.prepare<[], LastImport>(`
    SELECT h.id, h.file_name AS fileName, a.display_name AS staffName, h.imported_at AS importedAt,
           json_array_length(h.changes, '$.newParts') AS added,
           json_array_length(h.changes, '$.updates') AS updated
    FROM import_history h JOIN accounts a ON a.id = h.imported_by
    WHERE h.id = (SELECT MAX(id) FROM import_history) AND h.undone_at IS NULL
  `).get();
  return { ok: true, last: last ?? null } as const;
}

export function reviewUndo(db: Database, session: string | undefined, id: number) {
  const access = requireStaff(db, session);
  if (!access.ok) return access;

  const latest = db.prepare<[], { id: number; changes: string; undone_at: number | null }>(`
    SELECT id, changes, undone_at FROM import_history ORDER BY id DESC LIMIT 1
  `).get();
  if (!latest || latest.id !== id || latest.undone_at !== null) {
    return {
      ok: false, reason: "unavailable",
      error: "This import has already been undone or a newer file was saved. No changes were made.",
    } as const;
  }

  const { updates, newParts }: Changes = JSON.parse(latest.changes);
  const matches = db.prepare(`
    SELECT 1 FROM parts WHERE part_number = @partNumber AND description = @description
      AND list_price_cents = @listPriceCents AND stock = @stock
  `);
  for (const part of [...newParts, ...updates.map(update => update.proposed)]) {
    if (!matches.get(part)) {
      return {
        ok: false, reason: "changed",
        error: `${part.partNumber} has changed since this import. No parts were restored or removed.`,
      } as const;
    }
  }

  return {
    ok: true,
    staffId: access.staffId,
    reviewToken: signReview("undo", session, id, latest.changes),
    restore: updates.map(({ current, proposed }) => ({ current: proposed, proposed: current })),
    remove: newParts,
  } as const;
}

export type UndoReview = Extract<ReturnType<typeof reviewUndo>, { ok: true }>;

export function undoImport(db: Database, session: string | undefined, id: number, reviewToken: string) {
  const undo = db.transaction(() => {
    // Recheck identity, latest import and every affected value under the same write lock.
    const review = reviewUndo(db, session, id);
    if (!review.ok) return review;
    if (!sameReview(review.reviewToken, reviewToken)) {
      return { ok: false, reason: "review-required", error: "Review this import again before undoing it." } as const;
    }

    const restore = db.prepare(`
      UPDATE parts SET description = @description, list_price_cents = @listPriceCents, stock = @stock
      WHERE part_number = @partNumber
    `);
    const remove = db.prepare("DELETE FROM parts WHERE part_number = ?");
    for (const { proposed } of review.restore) {
      if (restore.run(proposed).changes !== 1) throw new Error("Part was not restored");
    }
    for (const part of review.remove) {
      if (remove.run(part.partNumber).changes !== 1) throw new Error("Part was not removed");
    }
    const recorded = db.prepare(`
      UPDATE import_history SET undone_by = ?, undone_at = ? WHERE id = ? AND undone_at IS NULL
    `).run(review.staffId, Date.now(), id);
    if (recorded.changes !== 1) throw new Error("Undo was not recorded");

    return { ok: true, restored: review.restore.length, removed: review.remove.length } as const;
  });

  try {
    return undo.immediate();
  } catch {
    return { ok: false, reason: "undo-failed", error: "Undo failed. No changes were saved. Please try again." } as const;
  }
}
