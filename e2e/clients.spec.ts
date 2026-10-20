// #29: adding and renaming Clients on the agency Clients list, and each Client's config page.
// Writes are checked against what the fake backend recorded. Screenshots go to
// .scratch/leads-dashboard/screens/29/ for the ticket.
import { expect, test } from "@playwright/test";
import { CLIENT_IDS, seededClients, signedInWith } from "./fake-backend";
import { screenshots, switcher } from "./helpers";

const shot = screenshots(29);

test("adding a Client puts it in the list and the switcher", async ({ page }) => {
  const backend = await signedInWith(page, []);
  await page.goto("/clients");
  await expect(page.locator("tbody tr")).toHaveCount(15);

  await page.getByLabel("New Client's name").fill("  Lone Star Gutters ");
  await shot(page, "1-add-client");
  await page.getByRole("button", { name: "Add Client" }).click();

  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(16);
  await expect(rows.filter({ hasText: "Lone Star Gutters" })).toContainText("None connected");
  await expect(page.getByLabel("New Client's name")).toHaveValue("");
  expect(backend.writes).toEqual([
    { table: "clients", method: "POST", filters: {}, body: { name: "Lone Star Gutters" } },
  ]);

  await switcher(page).click();
  await expect(page.getByRole("menuitem", { name: /Lone Star Gutters$/ })).toBeVisible();
  await shot(page, "2-added-in-switcher");
});

// #54: the Clients with Facade email work that CallSling's seed left out. Home Base Roofing is
// North Dallas Roofing (checked on #54), so it isn't one of them.
test("the Clients with Facade email work are in the list and the switcher, each with a config page", async ({
  page,
}) => {
  await signedInWith(page, []);
  const added = ["Adventure Rhyme", "Omerta Tattoo", "The Wedge", "Trinity Hearing"];
  await page.goto("/clients");
  await expect(page.locator("tbody tr")).toHaveCount(15);
  await expect(page.locator("tbody tr").filter({ hasText: "Home Base" })).toHaveCount(0);

  for (const name of added) {
    await expect(page.locator("tbody tr").filter({ hasText: name })).toContainText(
      "None connected",
    );
    await switcher(page).click();
    await expect(page.getByRole("menuitem", { name: new RegExp(`${name}$`) })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("link", { name: `Config of ${name}` }).click();
    await expect(page).toHaveURL(/\/clients\/[^/]+\/config$/);
    await expect(page.locator("h1")).toHaveText(name);
    await expect(page.getByRole("region", { name: "CallSling" })).toContainText("No CallSling");
    await page.goto("/clients");
  }
  await screenshots(54)(page, "1-clients-list");
});

test("a blank or duplicate name is refused with a message", async ({ page }) => {
  const backend = await signedInWith(page, []);
  await page.goto("/clients");
  await expect(page.locator("tbody tr")).toHaveCount(15);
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

  // Added elsewhere since the list loaded, in another case and spacing: the database's unique
  // name refuses it, as the app's check would have.
  backend.tables.clients.push({ ...seededClients()[0]!, id: "elsewhere", name: "GUTTER  co" });
  await name.fill("Gutter Co");
  await add.click();
  await expect(page.getByRole("alert")).toHaveText("There's already a Client named Gutter Co.");
  // and the list catches up with the Client that was added.
  await expect(page.locator("tbody tr").filter({ hasText: "GUTTER co" })).toHaveCount(1);
  expect(backend.writes).toEqual([]);
});

test("renaming a Client on the list updates the list, the switcher and its view", async ({
  page,
}) => {
  const backend = await signedInWith(page, []);
  await page.goto("/clients");
  const row = page.locator("tbody tr").filter({ hasText: "Johns Roofing" });
  const editing = page
    .locator("tbody tr")
    .filter({ has: page.getByLabel("Name of Johns Roofing") });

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

test("a Client's config page shows its CallSling company and saves its Facade email", async ({
  page,
}) => {
  const backend = await signedInWith(page, []);
  await page.goto("/clients");
  await page.getByRole("link", { name: "Config of Flying Cow Roofing" }).click();

  await expect(page).toHaveURL(new RegExp(`/clients/${CLIENT_IDS.flyingCow}/config$`));
  await expect(page.locator("h1")).toHaveText("Flying Cow Roofing");
  await expect(switcher(page)).toContainText("Agency");
  await expect(page.getByLabel("Name of Flying Cow Roofing")).toHaveValue("Flying Cow Roofing");
  const callsling = page.getByRole("region", { name: "CallSling" });
  await expect(callsling).toContainText("Flying Cow Roofing");
  await expect(callsling).toContainText("Campaign: WB Roofing");
  await expect(callsling.getByRole("link", { name: /CallSling page/ })).toHaveAttribute(
    "href",
    "/callsling",
  );

  const facade = page.getByRole("textbox", { name: "Facade email" });
  await expect(facade).toHaveValue("");
  await facade.fill("not an address");
  await page.getByRole("button", { name: "Save Facade email" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "That isn't an email address. It looks like name@example.com.",
  );
  await facade.fill(" leads@flyingcow.example ");
  await page.getByRole("button", { name: "Save Facade email" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  expect(backend.writes).toEqual([
    {
      table: "clients",
      method: "PATCH",
      filters: { id: `eq.${CLIENT_IDS.flyingCow}` },
      body: { facade_email: "leads@flyingcow.example" },
    },
  ]);
  await shot(page, "5-config-page");

  await page.reload();
  await expect(page.getByRole("textbox", { name: "Facade email" })).toHaveValue(
    "leads@flyingcow.example",
  );

  // Emptying the field clears it.
  await page.getByRole("textbox", { name: "Facade email" }).fill("");
  await page.getByRole("button", { name: "Save Facade email" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  expect(backend.writes[1]?.body).toEqual({ facade_email: null });
});

test("renaming a Client on its config page", async ({ page }) => {
  const backend = await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.northDallas}/config`);

  await page.getByLabel("Name of North Dallas Roofing").fill("North Dallas Roofing Co");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("North Dallas Roofing Co");
  await expect(page.getByLabel("Name of North Dallas Roofing Co")).toHaveValue(
    "North Dallas Roofing Co",
  );
  expect(backend.writes).toEqual([
    {
      table: "clients",
      method: "PATCH",
      filters: { id: `eq.${CLIENT_IDS.northDallas}` },
      body: { name: "North Dallas Roofing Co" },
    },
  ]);
});

// Review of #27, 2026-10-18: text typed while a save is pending was lost when the save landed, so
// the fields can't be changed until it has.
test("nothing can be typed over a pending save", async ({ page }) => {
  const backend = await signedInWith(page, []);
  await page.goto("/clients");
  await expect(page.locator("tbody tr")).toHaveCount(15);

  // Adding a Client.
  let release = backend.holdWrites();
  const newName = page.getByLabel("New Client's name");
  await newName.fill("Lone Star Gutters");
  await page.getByRole("button", { name: "Add Client" }).click();
  await expect(newName).toBeDisabled();
  await expect(page.getByRole("button", { name: "Adding…" })).toBeDisabled();
  release();
  await expect(newName).toBeEnabled();
  await expect(newName).toHaveValue("");

  // Renaming one on the list.
  await page.getByRole("button", { name: "Rename Johns Roofing" }).click();
  const editing = page
    .locator("tbody tr")
    .filter({ has: page.getByLabel("Name of Johns Roofing") });
  release = backend.holdWrites();
  await editing.getByLabel("Name of Johns Roofing").fill("John's Roofing");
  await editing.getByRole("button", { name: "Save" }).click();
  await expect(editing.getByLabel("Name of Johns Roofing")).toBeDisabled();
  await expect(editing.getByRole("button", { name: "Saving…" })).toBeDisabled();
  await expect(editing.getByRole("button", { name: "Cancel" })).toBeDisabled();
  release();
  await expect(page.locator("tbody tr").filter({ hasText: "John's Roofing" })).toHaveCount(1);

  // The name and the Facade email on a config page.
  await page.goto(`/clients/${CLIENT_IDS.northDallas}/config`);
  release = backend.holdWrites();
  const name = page.getByLabel("Name of North Dallas Roofing");
  await name.fill("North Dallas Roofing Co");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(name).toBeDisabled();
  release();
  await expect(page.locator("h1")).toHaveText("North Dallas Roofing Co");
  await expect(page.getByLabel("Name of North Dallas Roofing Co")).toBeEnabled();

  release = backend.holdWrites();
  const facade = page.getByRole("textbox", { name: "Facade email" });
  await facade.fill("leads@northdallas.example");
  await page.getByRole("button", { name: "Save Facade email" }).click();
  await expect(facade).toBeDisabled();
  release();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(facade).toBeEnabled();
  await expect(facade).toHaveValue("leads@northdallas.example");
});

test("an address that matches no Client says so, on the view and the config page", async ({
  page,
}) => {
  await signedInWith(page, []);
  for (const address of ["/clients/no-such-client", "/clients/no-such-client/config"]) {
    await page.goto(address);
    await expect(page.getByRole("heading", { name: "No such Client" })).toBeVisible();
    await expect(page.getByRole("link", { name: "See every Client" })).toHaveAttribute(
      "href",
      "/clients",
    );
  }
});

test("a Client with no CallSling company says so on its config page", async ({ page }) => {
  await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.svi}/config`);

  await expect(page.locator("h1")).toHaveText("SVI Insurance Group");
  await expect(page.getByRole("region", { name: "CallSling" })).toContainText("No CallSling");
  await shot(page, "6-config-no-callsling");
});

test("Art Electric & HVAC's config page shows both its CallSling companies and its flag", async ({
  page,
}) => {
  await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.art}/config`);

  await expect(page.locator("header")).toContainText("Needs your answer:");
  const callsling = page.getByRole("region", { name: "CallSling" });
  await expect(callsling).toContainText("Campaign: Art Electric & HVAC");
  await expect(callsling).toContainText("Campaign: Art HVAC");
});

test("on a phone, the config page still works", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  await expect(page.getByRole("textbox", { name: "Facade email" })).toBeVisible();
  await shot(page, "7-phone-config");
});
