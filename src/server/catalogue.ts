import type { Database } from "better-sqlite3";
import type { Part } from "./parse-parts";
import { requireStaff } from "./permissions";

const pageSize = 10;
const matches = `WHERE @term = ''
  OR instr(lowercase(part_number), @term) > 0
  OR instr(lowercase(description), @term) > 0`;

export function listCatalogue(db: Database, session: string | undefined, query: Record<string, unknown>) {
  const access = requireStaff(db, session);
  if (!access.ok) return access;

  const term = typeof query.q === "string" ? query.q.trim() : "";
  const filter = { term: term.toLowerCase() };
  const requested = typeof query.page === "string" && /^[1-9]\d*$/.test(query.page) ? Number(query.page) : 1;

  // Read the count and page from the same catalogue, even if another import finishes.
  return db.transaction(() => {
    const total = Number(db.prepare(`SELECT count(*) FROM parts ${matches}`).pluck().get(filter));
    const pages = Math.ceil(total / pageSize);
    const page = Math.min(requested, pages || 1);
    const offset = (page - 1) * pageSize;
    const parts = db.prepare<{ term: string; limit: number; offset: number }, Part>(`
      SELECT part_number AS partNumber, description, list_price_cents AS listPriceCents, stock
      FROM parts ${matches}
      ORDER BY part_number LIMIT @limit OFFSET @offset
    `).all({ ...filter, limit: pageSize, offset });

    return { ok: true, term, total, page, pages, offset, parts } as const;
  })();
}
