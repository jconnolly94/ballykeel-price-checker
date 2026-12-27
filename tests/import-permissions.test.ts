import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { confirmImport } from "../src/server/confirm-import";
import { openDatabase } from "../src/server/database";
import { previewImport } from "../src/server/preview-import";
import { hashPassword } from "../src/server/credentials";
import { signIn, signOut } from "../src/server/sessions";
import { sample, seedCatalogue, seedImportSessions } from "./catalogue-fixture";

let db: ReturnType<typeof openDatabase>;
let staff: string;
let garage: string;
let reviewToken: string;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T17:29:00Z"));
  db = openDatabase(":memory:");
  seedCatalogue(db);
  ({ staff, garage } = seedImportSessions(db, Date.parse("2026-12-01T17:30:00Z")));
  const preview = previewImport(db, staff, sample);
  if (!preview.ok) throw new Error(preview.error);
  reviewToken = preview.reviewToken;
});

afterEach(() => {
  vi.useRealTimers();
  db.close();
});

function expectDenied(token: string | undefined, reason: "sign-in-required" | "forbidden") {
  const writes = db.prepare("SELECT total_changes()").pluck();
  const before = writes.get();
  const error = reason === "forbidden" ? "Only staff can do that." : "Please sign in again.";
  const denied = { ok: false, reason, error };

  expect(previewImport(db, token, sample)).toStrictEqual(denied);
  expect(confirmImport(db, token, sample, reviewToken)).toStrictEqual(denied);
  expect(writes.get()).toBe(before);
}

describe("staff-only imports", () => {
  it("denies a garage even with a genuine staff review token", () => {
    expectDenied(garage, "forbidden");
  });

  it("requires sign-in for an absent or unknown session", () => {
    expectDenied(undefined, "sign-in-required");
    expectDenied("unknown", "sign-in-required");
  });

  it("rejects a session that expired between preview and confirmation", () => {
    vi.setSystemTime(new Date("2026-12-01T17:30:00Z"));
    expectDenied(staff, "sign-in-required");
  });

  it("rejects the original staff token after sign-out", () => {
    signOut(db, staff);
    expectDenied(staff, "sign-in-required");
  });

  it("requires a fresh preview after the same staff member signs in again", async () => {
    signOut(db, staff);
    const password = "Test staff passphrase";
    db.prepare("UPDATE accounts SET password_hash = ? WHERE id = 1").run(await hashPassword(password));
    const session = await signIn(db, "staff", password);
    if (!session.ok) throw new Error(session.error);

    const previous = confirmImport(db, session.token, sample, reviewToken);
    expect(previous).toMatchObject({ ok: false, reason: "review-required" });

    const fresh = previewImport(db, session.token, sample);
    if (!fresh.ok) throw new Error(fresh.error);
    expect(confirmImport(db, session.token, sample, fresh.reviewToken)).toMatchObject({
      ok: true, added: 1, updated: 2,
    });
  });

  it("reads the current role even if the session started as staff", () => {
    db.exec("UPDATE accounts SET role = 'garage', price_level = 'Gold' WHERE role = 'staff'");
    expectDenied(staff, "forbidden");
  });
});
