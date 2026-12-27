import type { Database } from "better-sqlite3";
import { z } from "zod";
import { requireStaff, type AccessDenied } from "./permissions";
import { priceLevels, type PriceLevel } from "./sessions";

export type Garage = { id: number; displayName: string; priceLevel: PriceLevel };
type ChangeResult =
  | { ok: true; garage: Garage }
  | AccessDenied
  | { ok: false; reason: "invalid-change" | "garage-not-found"; error: string };

const levelChange = z.object({
  garageId: z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)]).pipe(z.int().positive()),
  priceLevel: z.enum(priceLevels),
});

export function listGarages(
  db: Database,
  sessionToken: string | undefined,
): { ok: true; garages: Garage[] } | AccessDenied {
  const access = requireStaff(db, sessionToken);
  if (!access.ok) return access;

  const garages = db.prepare<[], Garage>(`
    SELECT id, display_name AS displayName, price_level AS priceLevel
    FROM accounts WHERE role = 'garage' ORDER BY display_name COLLATE NOCASE, id
  `).all();
  return { ok: true, garages };
}

export function changeGarageLevel(
  db: Database,
  sessionToken: string | undefined,
  input: unknown,
): ChangeResult {
  const access = requireStaff(db, sessionToken);
  if (!access.ok) return access;

  const change = levelChange.safeParse(input);
  if (!change.success) {
    return { ok: false, reason: "invalid-change", error: "Choose a garage and a valid price level." };
  }

  const garage = db.prepare<[PriceLevel, number], Garage>(`
    UPDATE accounts SET price_level = ?
    WHERE id = ? AND role = 'garage'
    RETURNING id, display_name AS displayName, price_level AS priceLevel
  `).get(change.data.priceLevel, change.data.garageId);
  if (!garage) {
    return { ok: false, reason: "garage-not-found", error: "Garage not found. Refresh the list and try again." };
  }
  return { ok: true, garage };
}
