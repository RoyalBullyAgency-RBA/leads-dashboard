// #30: the CallSling page links each CallSling company to a Client. #101: its checks are Health's;
// it keeps one line saying whether anything there is failing. Screenshots go to
// .scratch/leads-dashboard/screens/30/ and .../101/ for the tickets.
import { expect, test, type Page } from "@playwright/test";
import {
  CLIENT_IDS,
  fakeCall,
  fakeDelivery,
  seededCompanies,
  signedInWith,
  type FakeHealth,
} from "./fake-backend";
import { leadRows, screenshots, switcher, switcherOption } from "./helpers";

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
  await expect
    .poll(() => backend.writes)
    .toEqual([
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
  await switcherOption(page, /Trake Construction/).click();
  await expect(page.locator("h1")).toHaveText("Trake Construction");
  await expect(leadRows(page)).toHaveCount(1);
  await expect(leadRows(page).first()).toContainText("(555) 010-0301");

  // Flying Cow has no connection now, so the switcher leaves it out (#174); its address still
  // opens it.
  await switcher(page).click();
  await expect(switcherOption(page, /Flying Cow Roofing/)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}`);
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
  await expect
    .poll(() => backend.writes)
    .toEqual([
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

  // Listed in the switcher as soon as its first connection is linked (#174, story 7).
  await switcher(page).click();
  await switcherOption(page, /SVI Insurance Group/).click();
  await expect(page.locator("h1")).toHaveText("SVI Insurance Group");
  await expect(leadRows(page)).toHaveCount(1);
  await expect(leadRows(page).first()).toContainText("(555) 010-0302");
});

test("the deliveries refresh, and a new company appears as it calls", async ({ page }) => {
  const backend = await signedInWith(page, deliveries.slice(0, 1));
  await page.goto("/callsling");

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
  await expect(companyRows(page)).toHaveCount(12);
  await expect(rowFor(page, "Fresh Paint Spring")).toContainText("New: seen in 1 call");
  await shot(page, "5-deliveries-refreshed");
});

test("on a phone, a company can still be linked", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const backend = await signedInWith(page, deliveries);
  await page.goto("/callsling");

  await pickerFor(page, "Fresh Paint Spring").selectOption({ label: "Nu Sunn" });

  await expect(pickerFor(page, "Fresh Paint Spring")).toHaveValue(CLIENT_IDS.nuSunn);
  await expect.poll(() => backend.writes).toHaveLength(1);
  await shot(page, "6-phone", rowFor(page, "Fresh Paint Spring"));
});

test("a company can be set back to not assigned", async ({ page }) => {
  const backend = await signedInWith(page, deliveries);
  await page.goto("/callsling");

  await pickerFor(page, "Nu Sunn").selectOption({ label: "Not assigned" });

  await expect(pickerFor(page, "Nu Sunn")).toHaveValue("");
  await expect(pickerFor(page, "Nu Sunn")).toBeEnabled();
  await expect
    .poll(() => backend.writes)
    .toEqual([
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
  await expect
    .poll(() => backend.writes)
    .toEqual([
      {
        table: "callsling_companies",
        method: "PATCH",
        filters: { company_id: "eq.41994" },
        body: { client_id: CLIENT_IDS.anderson },
      },
    ]);
});

// #101: Health is the one place to look. The CallSling page keeps its settings and data, with one
// line from Health beside the webhook address.
const healthShot = screenshots(101);
const webhook = (page: Page) => page.getByRole("region", { name: "Webhook" });
const summary = (page: Page) => webhook(page).getByRole("link", { name: /^Health:/ });

const result = (key: string, status: FakeHealth["status"]): FakeHealth => ({
  system: "callsling",
  key,
  status,
  checked_at: "2026-10-20T16:55:00Z",
  failing_since: status === "failed" ? "2026-10-20T14:15:00Z" : null,
  message: `${key} is ${status}`,
  retry_at: null,
});

test("the page has no checks of its own, and keeps the webhook address and its data", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1300 });
  await signedInWith(page, deliveries, {
    health: [result("server", "ok"), result("sync", "ok"), result("webhook", "info")],
  });
  await page.goto("/callsling");

  await expect(webhook(page)).toContainText("/functions/v1/callsling-webhook");
  await expect(page.getByRole("region", { name: "Numbers" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Deliveries" }).locator("li")).toHaveCount(2);
  await expect(companyRows(page)).toHaveCount(12);
  for (const check of ["Refused deliveries", "15-minute sync", "Signature key", "API key"])
    await expect(page.getByText(check, { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Test now" })).toHaveCount(0);
  // Info and OK rows leave it all OK.
  await expect(summary(page)).toHaveText("Health: all OK");
  await healthShot(page, "1-all-ok", webhook(page));
});

test("the summary counts Health's failing rows, and links to Health", async ({ page }) => {
  const backend = await signedInWith(page, [], {
    health: [
      result("server", "ok"),
      result("allowlist", "failed"),
      result("api-key", "not-reached"),
      result("rate-limit", "not-reached"),
      result("sync", "failed"),
      result("refused-deliveries", "warn"),
    ],
  });
  await page.goto("/callsling");

  // Only failed rows count: amber and "not reached" are Health's to explain.
  await expect(summary(page)).toHaveText("Health: 2 failing");
  await healthShot(page, "2-failing", webhook(page));

  // It follows Health as it changes.
  backend.tables.health = backend.tables.health.map((row) =>
    row.key === "sync" ? { ...row, status: "ok", failing_since: null } : row,
  );
  await expect(summary(page)).toHaveText("Health: 1 failing");

  await summary(page).click();
  await expect(page.locator("h1")).toHaveText("Health");
});

test("before Health has recorded anything, the summary says so", async ({ page }) => {
  await signedInWith(page, []);
  await page.goto("/callsling");

  await expect(summary(page)).toHaveText("Health: nothing checked yet");
});
