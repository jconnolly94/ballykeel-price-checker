import type { Database } from "better-sqlite3";
import { getSessionAccount } from "./sessions";

export type AccessDenied = {
  ok: false;
  reason: "sign-in-required" | "forbidden";
  error: string;
};

export function requireStaff(db: Database, token: string | undefined): { ok: true } | AccessDenied {
  const account = getSessionAccount(db, token);
  if (!account) {
    return { ok: false, reason: "sign-in-required", error: "Please sign in again." };
  }
  if (account.role !== "staff") {
    return { ok: false, reason: "forbidden", error: "Only staff can do that." };
  }
  return { ok: true };
}
