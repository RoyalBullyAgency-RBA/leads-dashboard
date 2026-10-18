// #29: adding and renaming Clients on the agency Clients list, and each Client's config page.
// Writes are checked against what the fake backend recorded. Screenshots go to
// .scratch/leads-dashboard/screens/29/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_IDS, seededClients, signedInWith } from "./fake-backend";

async function shot(page: Page, name: string) {
  await page.waitForTimeout(300); // let colour transitions finish
  await page.screenshot({ path: `.scratch/leads-dashboard/screens/29/${name}.png` });
}

const switcher = (page: Page) => page.getByRole("button", { name: /^Switch Client/ });

test("adding a Client puts it in the list and the switcher", async ({ page }) => {
  const backend = await signedInWith(page, []);
  await page.goto("/clients");
  await expect(page.locator("tbody tr")).toHaveCount(11);

  await page.getByLabel("New Client's name").fill("  Lone Star Gutters ");
  await shot(page, "1-add-client");
  await page.getByRole("button", { name: "Add Client" }).click();

  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(12);
  await expect(rows.filter({ hasText: "Lone Star Gutters" })).toContainText("None connected");
  await expect(page.getByLabel("New Client's name")).toHaveValue("");
  expect(backend.writes).toEqual([
    { table: "clients", method: "POST", filters: {}, body: { name: "Lone Star Gutters" } },
  ]);

  await switcher(page).click();
  await expect(page.getByRole("menuitem", { name: /Lone Star Gutters$/ })).toBeVisible();
  await shot(page, "2-added-in-switcher");
});

test("a blank or duplicate name is refused with a message", async ({ page }) => {
  const backend = await signedInWith(page, []);
  await page.goto("/clients");
  await expect(page.locator("tbody tr")).toHaveCount(11);
  const name = page.getByLabel("New Client's name");
  const add = page.getByRole("button", { name: "Add Client" });

  await name.fill("   ");
  await add.click();
  await expect(page.getByRole("alert")).toHaveText("Type the Client's name.");

  // The same name in another case is the same Client.
  await name.fill("flying cow roofing");
  await add.click();
  await expect(page.getByRole("alert")).toHaveText(
    "There's already a Client named Flying Cow Roofing.",
  );
  await shot(page, "3-duplicate-refused");
  expect(backend.writes).toEqual([]);

  // Added elsewhere since the list loaded: the database's unique name refuses it.
  backend.tables.clients.push({ ...seededClients()[0]!, id: "elsewhere", name: "Gutter Co" });
  await name.fill("Gutter Co");
  await add.click();
  await expect(page.getByRole("alert")).toHaveText("There's already a Client named Gutter Co.");
  // and the list catches up with the Client that was added.
  await expect(page.locator("tbody tr").filter({ hasText: "Gutter Co" })).toHaveCount(1);
  expect(backend.writes).toEqual([]);
});

test("renaming a Client on the list updates the list, the switcher and its view", async ({
  page,
}) => {
  const backend = await signedInWith(page, []);
  await page.goto("/clients");
  const row = page.locator("tbody tr").filter({ hasText: "Johns Roofing" });
  const editing = page.locator("tbody tr").filter({ has: page.getByLabel("Name of Johns Roofing") });

  await row.getByRole("button", { name: "Rename Johns Roofing" }).click();
  const name = editing.getByLabel("Name of Johns Roofing");
  await expect(name).toHaveValue("Johns Roofing");
  // Another Client's name is refused, and nothing is saved.
  await name.fill("Nu Sunn");
  await editing.getByRole("button", { name: "Save" }).click();
  await expect(editing.getByRole("alert")).toHaveText("There's already a Client named Nu Sunn.");
  await name.fill("John's Roofing");
  await shot(page, "4-rename-on-list");
  await editing.getByRole("button", { name: "Save" }).click();

  await expect(page.locator("tbody tr").filter({ hasText: "John's Roofing" })).toHaveCount(1);
  // Its CallSling campaign keeps CallSling's name.
  await expect(page.getByRole("link", { name: "Johns Roofing", exact: true })).toHaveCount(0);
  await expect(page.locator("tbody")).toContainText("CallSling · Johns Roofing");
  expect(backend.writes).toEqual([
    {
      table: "clients",
      method: "PATCH",
      filters: { id: `eq.${CLIENT_IDS.johns}` },
      body: { name: "John's Roofing" },
    },
  ]);

  await switcher(page).click();
  await page.getByRole("menuitem", { name: /John's Roofing$/ }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${CLIENT_IDS.johns}$`));
  await expect(page.locator("h1")).toHaveText("John's Roofing");
  await expect(switcher(page)).toContainText("John's Roofing");
});
