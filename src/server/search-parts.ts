import type { Database } from "better-sqlite3";
import type { Part } from "./parse-parts";
import type { AccessDenied } from "./permissions";
import { getSessionAccount, type PriceLevel } from "./sessions";

export const discountPercent = { Bronze: 10n, Silver: 15n, Gold: 20n };
const resultLimit = 50;

function discountedCents(listPriceCents: number, level: PriceLevel) {
  // Keep the multiplication exact. Adding half a cent before integer division rounds ties up.
  const hundredthsOfCent = BigInt(listPriceCents) * (100n - discountPercent[level]);
  return Number((hundredthsOfCent + 50n) / 100n);
}

type GaragePart = { partNumber: string; description: string; priceCents: number; inStock: boolean };
type SearchResult = { ok: true; parts: GaragePart[]; hasMore: boolean } | AccessDenied;

export function searchParts(
  db: Database,
  sessionToken: string | undefined,
  query: Record<string, unknown>,
): SearchResult {
  const account = getSessionAccount(db, sessionToken);
  if (!account) {
    return { ok: false, reason: "sign-in-required", error: "Please sign in again." };
  }
  if (account.role !== "garage") {
    return { ok: false, reason: "forbidden", error: "Only garages can look up their prices." };
  }

  // The only search parameter we use is the text to find.
  const term = typeof query.q === "string" ? query.q.trim() : "";
  if (!term) return { ok: true, parts: [], hasMore: false };

  const matches = db.prepare<{ term: string; limit: number }, Part>(`
    SELECT part_number AS partNumber, description, list_price_cents AS listPriceCents, stock
    FROM parts
    WHERE instr(lower(part_number), lower(@term)) > 0
       OR instr(lower(description), lower(@term)) > 0
    ORDER BY (part_number = upper(@term)) DESC, part_number
    LIMIT @limit
  `).all({ term, limit: resultLimit + 1 });

  const parts = matches.slice(0, resultLimit).map((part) => ({
    partNumber: part.partNumber,
    description: part.description,
    priceCents: discountedCents(part.listPriceCents, account.priceLevel),
    inStock: part.stock > 0,
  }));
  return { ok: true, parts, hasMore: matches.length > resultLimit };
}
