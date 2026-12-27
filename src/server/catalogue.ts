import type { Database } from "better-sqlite3";
import type { Part } from "./parse-parts";
import { partMatch } from "./part-match";
import { requireStaff } from "./permissions";

const pageSize = 10;
const matches = `WHERE @term = '' OR ${partMatch}`;

export function listCatalogue(db: Database, session: string | undefined, query: Record<string, unknown>) {
  const access = requireStaff(db, session);
  if (!access.ok) return access;

  const term = typeof query.q === "string" ? query.q.trim() : "";
  const requested = typeof query.page === "string" && /^[1-9]\d*$/.test(query.page) ? Number(query.page) : 1;

  // Read the count and page from the same catalogue, even if another import finishes.
  return db.transaction(() => {
    const total = Number(db.prepare(`SELECT count(*) FROM parts ${matches}`).pluck().get({ term }));
    const pages = Math.ceil(total / pageSize);
    const page = Math.min(requested, pages || 1);
    const offset = (page - 1) * pageSize;
    const parts = db.prepare<{ term: string; limit: number; offset: number }, Part>(`
      SELECT part_number AS partNumber, description, list_price_cents AS listPriceCents, stock
      FROM parts ${matches}
      ORDER BY part_number LIMIT @limit OFFSET @offset
    `).all({ term, limit: pageSize, offset });

    return { ok: true, term, total, page, pages, offset, parts } as const;
  })();
}
