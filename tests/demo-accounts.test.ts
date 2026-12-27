import { afterEach, beforeEach, expect, it } from "vitest";
import { addDemoAccounts } from "../scripts/demo-accounts";
import { openDatabase } from "../src/server/database";
import { changeGarageLevel } from "../src/server/garage-levels";
import { getSessionAccount, signIn } from "../src/server/sessions";

let db: ReturnType<typeof openDatabase>;

beforeEach(() => {
  db = openDatabase(":memory:");
});

afterEach(() => {
  db.close();
});

it("preserves staff changes, credentials, sessions and parts when setup runs again", async () => {
  await addDemoAccounts(db);
  const staff = await signIn(db, "staff", "Desk-47");
  if (!staff.ok) throw new Error(staff.error);
  const garageId = db.prepare("SELECT id FROM accounts WHERE username = 'river'").pluck().get();
  expect(changeGarageLevel(db, staff.token, { garageId, priceLevel: "Gold" }).ok).toBe(true);
  db.exec("INSERT INTO parts VALUES ('FLT-0310', 'Oil filter', 995, 140)");

  const accounts = db.prepare("SELECT * FROM accounts ORDER BY id");
  const before = accounts.all();
  expect(await addDemoAccounts(db)).toBe(0);
  expect(accounts.all()).toEqual(before);
  expect(getSessionAccount(db, staff.token)?.role).toBe("staff");
  expect(db.prepare("SELECT stock FROM parts WHERE part_number = 'FLT-0310'").pluck().get()).toBe(140);
});
