// #30: the CallSling page links each CallSling company to a Client, and keeps its health checks.
// Screenshots go to .scratch/leads-dashboard/screens/30/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import {
  CLIENT_IDS,
  fakeCall,
  fakeDelivery,
  seededCompanies,
  signedInWith,
  type FakeSync,
} from "./fake-backend";
import { leadRows, screenshots, switcher } from "./helpers";

// WB Roofing is seeded as Flying Cow Roofing's; Fresh Paint Co isn't in the companies table.
const deliveries = [
  fakeDelivery(
    "cow",
    fakeCall(1, ["Flying Cow Roofing", 43373], ["WB Roofing", 13082531]),
    "2026-10-17T15:31:20Z",
  ),
  fakeDelivery(
    "new",
    fakeCall(2, ["Fresh Paint Co", 50009], ["Fresh Paint Spring", 13099999]),
    "2026-10-17T14:31:20Z",
  ),
];

const shot = screenshots(30);
const companyRows = (page: Page) =>
  page.getByRole("table", { name: "CallSling companies" }).locator("tbody tr");
// A company's picker and row, by its campaign. Every row's picker lists every Client's name, so
// a row is found by its picker rather than its text.
const pickerFor = (page: Page, campaign: string) =>
  page.getByRole("combobox", { name: `Client for ${campaign}`, exact: true });
const rowFor = (page: Page, campaign: string) =>
  companyRows(page).filter({ has: pickerFor(page, campaign) });

test("lists every seeded CallSling company with its campaign and its Client", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1300 }); // the whole table in one screenshot
  await signedInWith(page, deliveries);
  await page.goto("/callsling");

  await expect(page.locator("h1")).toHaveText("CallSling");
  const rows = companyRows(page);
  // The 11 seeded companies and the one known only from a delivery.
  await expect(rows).toHaveCount(12);
  await expect(rowFor(page, "WB Roofing")).toContainText("13082531");
  await expect(pickerFor(page, "WB Roofing")).toHaveValue(CLIENT_IDS.flyingCow);
  await expect(pickerFor(page, "WB Roofing").locator("option:checked")).toHaveText(
    "Flying Cow Roofing",
  );
  await expect(pickerFor(page, "Art HVAC").locator("option:checked")).toHaveText(
    "Art Electric & HVAC",
  );
  await expect(rowFor(page, "RoyalBully Agency")).toContainText("36147");
  await shot(page, "1-companies", page.getByRole("table", { name: "CallSling companies" }));
});

test("changing a link saves it, and the Client views follow at once", async ({ page }) => {
  const backend = await signedInWith(page, deliveries);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}`);
  await expect(leadRows(page)).toHaveCount(1);

  await page.goto("/callsling");
  await pickerFor(page, "WB Roofing").selectOption({ label: "Trake Construction" });

  await expect(pickerFor(page, "WB Roofing")).toBeEnabled();
  await expect(pickerFor(page, "WB Roofing")).toHaveValue(CLIENT_IDS.trake);
  expect(backend.writes).toEqual([
    {
      table: "callsling_companies",
      method: "PATCH",
      filters: { company_id: "eq.43373" },
      body: { client_id: CLIENT_IDS.trake },
    },
  ]);
  await shot(page, "2-relinked", rowFor(page, "WB Roofing"));

  // Through the switcher, without reloading the page.
  await switcher(page).click();
  await page.getByRole("menuitem", { name: /Trake Construction/ }).click();
  await expect(page.locator("h1")).toHaveText("Trake Construction");
  await expect(leadRows(page)).toHaveCount(1);
  await expect(leadRows(page).first()).toContainText("(555) 010-0301");

  await switcher(page).click();
  await page.getByRole("menuitem", { name: /Flying Cow Roofing/ }).click();
  await expect(page.locator("h1")).toHaveText("Flying Cow Roofing");
  await expect(page.getByText("No Messages yet")).toBeVisible();
});

test("a company known only from a delivery is listed as not assigned, and linking it saves its row", async ({
  page,
}) => {
  const backend = await signedInWith(page, deliveries);
  await page.goto("/callsling");

  const fresh = rowFor(page, "Fresh Paint Spring");
  await expect(fresh).toContainText("Fresh Paint Co");
  await expect(fresh).toContainText("Company 50009");
  await expect(fresh).toContainText("13099999");
  await expect(fresh).toContainText("New: seen in 1 call");
  await expect(pickerFor(page, "Fresh Paint Spring")).toHaveValue("");
  // Listed first, so it's noticed.
  await expect(companyRows(page).first()).toContainText("Fresh Paint Co");
  await shot(page, "3-unknown-company", fresh);

  await pickerFor(page, "Fresh Paint Spring").selectOption({ label: "SVI Insurance Group" });

  await expect(pickerFor(page, "Fresh Paint Spring")).toHaveValue(CLIENT_IDS.svi);
  await expect(fresh).not.toContainText("New:");
  expect(backend.writes).toEqual([
    {
      table: "callsling_companies",
      method: "POST",
      filters: {},
      body: {
        campaign_id: "13099999",
        campaign_name: "Fresh Paint Spring",
        company_name: "Fresh Paint Co",
        company_id: "50009",
        client_id: CLIENT_IDS.svi,
      },
    },
  ]);
  await expect(companyRows(page)).toHaveCount(12);
  await shot(page, "4-unknown-company-linked", fresh);

  await switcher(page).click();
  await page.getByRole("menuitem", { name: /SVI Insurance Group/ }).click();
  await expect(page.locator("h1")).toHaveText("SVI Insurance Group");
  await expect(leadRows(page)).toHaveCount(1);
  await expect(leadRows(page).first()).toContainText("(555) 010-0302");
});

test("the health checks still show and refresh, and a new company appears as it calls", async ({
  page,
}) => {
  const backend = await signedInWith(page, deliveries.slice(0, 1));
  await page.goto("/callsling");

  await expect(page.getByText("Last delivery received 17 Oct, ")).toBeVisible();
  await expect(page.getByText("Signature key", { exact: true })).toBeVisible();
  await expect(page.getByText("API key", { exact: true })).toBeVisible();
  const deliveryRows = page.getByRole("region", { name: "Deliveries" }).locator("li");
  await expect(deliveryRows).toHaveCount(1);
  await expect(companyRows(page)).toHaveCount(11);

  // CallSling sends a call from a company the app hasn't seen; the next refresh shows it.
  backend.tables.callsling_deliveries.unshift(
    fakeDelivery(
      "later",
      fakeCall(3, ["Fresh Paint Co", 50009], ["Fresh Paint Spring", 13099999]),
      "2026-10-18T09:00:00Z",
    ),
  );

  await expect(deliveryRows).toHaveCount(2);
  await expect(page.getByText("Last delivery received 18 Oct, ")).toBeVisible();
  await expect(companyRows(page)).toHaveCount(12);
  await expect(rowFor(page, "Fresh Paint Spring")).toContainText("New: seen in 1 call");
  await shot(page, "5-health-refreshed");
});

test("on a phone, a company can still be linked", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const backend = await signedInWith(page, deliveries);
  await page.goto("/callsling");

  await pickerFor(page, "Fresh Paint Spring").selectOption({ label: "Nu Sunn" });

  await expect(pickerFor(page, "Fresh Paint Spring")).toHaveValue(CLIENT_IDS.nuSunn);
  expect(backend.writes).toHaveLength(1);
  await shot(page, "6-phone", rowFor(page, "Fresh Paint Spring"));
});

test("a company can be set back to not assigned", async ({ page }) => {
  const backend = await signedInWith(page, deliveries);
  await page.goto("/callsling");

  await pickerFor(page, "Nu Sunn").selectOption({ label: "Not assigned" });

  await expect(pickerFor(page, "Nu Sunn")).toHaveValue("");
  await expect(pickerFor(page, "Nu Sunn")).toBeEnabled();
  expect(backend.writes).toEqual([
    {
      table: "callsling_companies",
      method: "PATCH",
      filters: { company_id: "eq.43220" },
      body: { client_id: null },
    },
  ]);
});

// #67: CallSling's own company list adds the companies the app lacked, as Not assigned. An
// Inactive campaign names no company, so a former company has none.
test("a company from CallSling's list with no campaign is not assigned, and links by its company ID", async ({
  page,
}) => {
  const former = {
    company_id: "41994",
    company_name: "Oak Point HVAC",
    campaign_id: null,
    campaign_name: null,
    client_id: null,
  };
  const backend = await signedInWith(page, deliveries, {
    callsling_companies: [...seededCompanies(), former],
  });
  await page.goto("/callsling");

  const picker = pickerFor(page, "Oak Point HVAC (41994)");
  const row = rowFor(page, "Oak Point HVAC (41994)");
  await expect(row).toContainText("Company 41994");
  await expect(row).toContainText("None in CallSling");
  await expect(picker).toHaveValue("");
  await shot(page, "7-former-company", row);

  await picker.selectOption({ label: "Anderson Plumbing" });

  await expect(picker).toHaveValue(CLIENT_IDS.anderson);
  expect(backend.writes).toEqual([
    {
      table: "callsling_companies",
      method: "PATCH",
      filters: { company_id: "eq.41994" },
      body: { client_id: CLIENT_IDS.anderson },
    },
  ]);
});

// #69: the 15-minute sync's last run, beside the other checks. Screenshots go to
// .scratch/leads-dashboard/screens/69/.
const syncShot = screenshots(69);
const syncRow = (page: Page) =>
  page.locator("div.flex.gap-3").filter({ hasText: "15-minute sync" });
const lastRun = (outcome: FakeSync["last_run_outcome"], message: string, startedAt: string) => ({
  callsling_sync: [
    {
      last_run_started_at: startedAt,
      last_run_ended_at: startedAt.replace(/:00Z$/, ":41Z"),
      last_run_outcome: outcome,
      last_run_message: message,
    },
  ],
});

test("the sync says it hasn't run before its first run", async ({ page }) => {
  await signedInWith(page, deliveries, {
    callsling_sync: [
      {
        last_run_started_at: null,
        last_run_ended_at: null,
        last_run_outcome: null,
        last_run_message: null,
      },
    ],
  });
  await page.goto("/callsling");

  await expect(syncRow(page)).toContainText("Hasn't run yet.");
  await expect(syncRow(page).getByLabel("Needs attention")).toBeVisible();
});

test("the sync's last run shows its time and result", async ({ page }) => {
  await signedInWith(
    page,
    deliveries,
    lastRun("done", "Read 5 pages: 107 rows, 3 new or changed.", "2026-10-20T16:45:00Z"),
  );
  await page.goto("/callsling");

  // In the browser's time zone, as every time on the page.
  await expect(syncRow(page)).toContainText(
    /Last run \d+ Oct, \d\d:45:00: Read 5 pages: 107 rows, 3 new or changed\./,
  );
  await expect(syncRow(page).getByLabel("OK")).toBeVisible();
  await syncShot(page, "1-last-run", syncRow(page));
});

test("a failed run shows CallSling's or our server's own message", async ({ page }) => {
  await signedInWith(
    page,
    deliveries,
    lastRun(
      "failed",
      "CallSling answered 403: Your server IP is not authorized",
      "2026-10-20T16:45:00Z",
    ),
  );
  await page.goto("/callsling");

  await expect(syncRow(page)).toContainText("Your server IP is not authorized");
  await expect(syncRow(page).getByLabel("Failing")).toBeVisible();
  await syncShot(page, "2-failed", syncRow(page));
});

test("a rate-limit pause needs attention but isn't a failure", async ({ page }) => {
  await signedInWith(
    page,
    deliveries,
    lastRun(
      "rate-limited",
      "CallSling's rate limit: Rate limit exceeded. Please try after 10 minutes. The sync resumes after 2026-10-20T16:55:00.000Z.",
      "2026-10-20T16:45:00Z",
    ),
  );
  await page.goto("/callsling");

  await expect(syncRow(page)).toContainText("Please try after 10 minutes.");
  await expect(syncRow(page).getByLabel("Needs attention")).toBeVisible();
});

test("a sync that hasn't run for a while says its timer may have stopped", async ({ page }) => {
  await signedInWith(
    page,
    deliveries,
    lastRun("done", "Read 4 pages: 2 rows, 0 new or changed.", "2026-10-20T15:00:00Z"),
  );
  await page.goto("/callsling");

  await expect(syncRow(page)).toContainText("Nothing has run since; its timer may have stopped.");
  await expect(syncRow(page).getByLabel("Needs attention")).toBeVisible();
});
