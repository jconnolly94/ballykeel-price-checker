import { expect, test, type Page } from "@playwright/test";

const passwords = { staff: "Desk-47", river: "River-21", hill: "Hill-32", bay: "Bay-43" };

async function signIn(page: Page, username: keyof typeof passwords) {
  await page.goto("/");
  await page.getByLabel("Username", { exact: true }).fill(username);
  await page.getByLabel("Password", { exact: true }).fill(passwords[username]);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(username === "staff" ? "/staff" : "/garage");
}

async function search(page: Page, part: string, expected: string) {
  await page.getByRole("searchbox").fill(part);
  // An unchanged price must come from the new search, not the previous screen.
  const nextSearch = page.waitForResponse((response) =>
    response.request().isNavigationRequest() && new URL(response.url()).searchParams.get("q") === part
  );
  await page.getByRole("button", { name: "Search", exact: true }).click();
  expect((await nextSearch).ok()).toBe(true);
  await expect(page.getByText(expected, { exact: true })).toBeVisible();
}

// Each run starts with a fresh catalogue. Import the same file used in the demo.
test.beforeAll(async ({ browser, baseURL }) => {
  const staff = await browser.newPage({ baseURL });
  await signIn(staff, "staff");
  await staff.getByLabel("Choose CSV file").setInputFiles("examples/parts.csv");
  await staff.getByRole("button", { name: "Review 4 changes" }).click();
  await staff.getByRole("button", { name: "Save 4 changes" }).click();
  await expect(staff.getByRole("heading", { name: "Catalogue updated" })).toBeVisible();
  await staff.close();
});

test("the same URL returns only the signed-in garage's own price", async ({ page, browser, baseURL }) => {
  const bay = await browser.newPage({ baseURL });
  const url = "/garage?q=FLT-0310&garageId=4&priceLevel=Gold";
  await signIn(page, "river");
  await signIn(bay, "bay");

  await page.goto("/staff");
  await expect(page).toHaveURL("/garage");
  await expect(page.getByRole("searchbox")).toBeVisible();
  expect(await page.content()).not.toMatch(/parts\.csv|Review and undo import|import_history/);

  await page.goto("/staff/catalogue?q=BAT-0075&role=staff");
  await expect(page).toHaveURL("/garage");
  await expect(page.getByRole("link", { name: "Catalogue" })).toHaveCount(0);
  expect(await page.content()).not.toMatch(/€112\.00|listPriceCents|6 in stock/);

  for (const [garage, expected] of [[page, "€8.96"], [bay, "€7.96"]] as const) {
    const response = await garage.goto(url);
    await expect(garage.getByText(expected, { exact: true })).toBeVisible();
    if (!response?.ok()) throw new Error("Garage search failed");
    const html = await response.text();
    expect([...new Set(html.match(/€[\d,.]+/g))]).toEqual([expected]);
    expect(html).not.toMatch(/listPriceCents|discountPercent/);
  }
  await bay.close();
});

test("a level change affects only that garage on its next search without signing in again", async ({ page, browser, baseURL }) => {
  const hill = await browser.newPage({ baseURL });
  const river = await browser.newPage({ baseURL });
  await signIn(hill, "hill");
  await signIn(river, "river");
  await search(hill, "FLT-0310", "€8.46");
  await search(river, "FLT-0310", "€8.96");

  await signIn(page, "staff");
  await page.getByRole("link", { name: "Price levels" }).click();
  await page.getByRole("searchbox").fill("Hill");
  const level = page.getByRole("combobox", { name: "Hill Garage" });
  await level.selectOption("Gold");
  await page.getByRole("button", { name: "Save price level for Hill Garage" }).click();
  await expect(page.getByText("Saved · Gold")).toBeVisible();
  await expect(level).toHaveValue("Gold");

  await search(hill, "FLT-0310", "€7.96");
  await search(river, "FLT-0310", "€8.96");
  await hill.close();
  await river.close();
});

test("Friday’s price is safe on cancel and recoverable after a mistaken save", async ({ page, browser, baseURL }) => {
  const river = await browser.newPage({ baseURL });
  await signIn(river, "river");
  await search(river, "BAT-0075", "€100.80");
  await signIn(page, "staff");
  await page.getByLabel("Choose CSV file").setInputFiles("examples/friday-mistake.csv");
  const battery = page.getByRole("row").filter({ hasText: "BAT-0075" });
  await expect(battery).toContainText("€112.00");
  await expect(battery).toContainText("€11.20");
  await expect(battery).toContainText("−90%");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("Import cancelled. No changes were saved.")).toBeVisible();

  await search(river, "BAT-0075", "€100.80");

  await page.getByLabel("Choose CSV file").setInputFiles("examples/friday-mistake.csv");
  await page.getByRole("button", { name: "Save 1 change" }).click();
  await expect(page.getByRole("heading", { name: "Catalogue updated" })).toBeVisible();
  await search(river, "BAT-0075", "€10.08");

  await page.getByRole("link", { name: "Catalogue" }).click();
  const entry = page.getByRole("listitem").filter({ hasText: "BAT-0075" });
  await expect(entry).toContainText("€11.20");
  await expect(entry).toContainText("6 in stock");
  await expect(page.getByRole("listitem")).toHaveCount(4); // The file only contained the battery.
  await expect(page.getByText("Out of stock (0)")).toBeVisible();

  await page.getByRole("link", { name: "Parts import" }).click();
  await page.getByRole("button", { name: "Review and undo import" }).click();
  await expect(battery).toContainText("€112.00");
  await page.getByRole("button", { name: "Undo import", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Import undone" })).toBeVisible();
  await page.getByRole("link", { name: "Catalogue" }).click();
  await expect(entry).toContainText("€112.00");
  await search(river, "BAT-0075", "€100.80");
  await river.close();
});
