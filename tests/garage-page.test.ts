import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import GaragePage from "../src/app/garage/page";
import { openDatabase } from "../src/server/database";
import { getSessionAccount } from "../src/server/sessions";
import { seedImportSessions } from "./catalogue-fixture";

// Stand in for the request cookie and file-backed database, keeping the real search and rendering.
const db = openDatabase(":memory:");
const { garage } = seedImportSessions(db);
vi.mock("../src/server/web-session", () => ({
  getDb: () => db,
  sessionToken: async () => garage,
  requireAccount: async () => getSessionAccount(db, garage),
}));

it("renders only the signed-in garage's price even when the URL names a Gold garage", async () => {
  try {
    db.exec(`
      INSERT INTO accounts (id, username, password_hash, display_name, role, price_level)
      VALUES (3, 'other', 'fixture-hash', 'Garage B', 'garage', 'Gold');
      INSERT INTO parts VALUES ('FLT-0310', 'Oil filter', 995, 140);
    `);
    const url = new URL("http://localhost/garage?q=FLT-0310&garageId=3&accountId=3&priceLevel=Gold&discount=20");
    const page = await GaragePage({ searchParams: Promise.resolve(Object.fromEntries(url.searchParams)) });
    const html = renderToStaticMarkup(page);

    expect(html).toContain("Oil filter");
    expect(html.match(/€[\d.,]+/g)).toEqual(["€8.96"]);
    expect(html).not.toMatch(/Garage B|Gold|Silver|Bronze|listPriceCents|priceLevel|discountPercent|(?:10|15|20)%|9\.95|8\.46|7\.96/);
  } finally {
    db.close();
  }
});
