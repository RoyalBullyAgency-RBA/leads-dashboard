// #30: the CallSling page links each CallSling company to a Client, and keeps its health checks.
// Screenshots go to .scratch/leads-dashboard/screens/30/ for the ticket.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { CLIENT_IDS, fakeDelivery, signedInWith } from "./fake-backend";

// A call in the shape of the real `user.call` delivery of 2026-10-17, with made-up numbers.
function call(id: number, company: [string, number], campaign: [string, number]) {
  return {
    event: "user.call",
    timestamp: 1792254678 - id * 3600,
    call: {
      call_id: id,
      call_duration: 95,
      caller_phone_number: `+1555010030${id}`,
      call_date: "2026-10-17 12:31:09",
      call_status: "completed",
      caller_city: null,
      caller_country: null,
      caller_state: null,
      direction: "Inbound",
      tracking_phone_number: `+1555010080${id}`,
      recording_url: null,
      tracking_number_id: 70000 + id,
      company: { company_name: company[0], company_id: company[1] },
      campaign: { campaign_name: campaign[0], campaign_id: campaign[1] },
    },
  };
}

// WB Roofing is seeded as Flying Cow Roofing's; Fresh Paint Co isn't in the companies table.
const deliveries = [
  fakeDelivery(
    "cow",
    call(1, ["WB Roofing", 50001], ["WB Roofing", 13082531]),
    "2026-10-17T15:31:20Z",
  ),
  fakeDelivery(
    "new",
    call(2, ["Fresh Paint Co", 50009], ["Fresh Paint Spring", 13099999]),
    "2026-10-17T14:31:20Z",
  ),
];

// The page scrolls inside the shell, not the window, so a full-page screenshot would stop at the
// fold: the shot is taken with `scrollTo` scrolled into view instead.
async function shot(page: Page, name: string, scrollTo?: Locator) {
  await scrollTo?.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300); // let colour transitions finish
  await page.screenshot({ path: `.scratch/leads-dashboard/screens/30/${name}.png` });
}

const switcher = (page: Page) => page.getByRole("button", { name: /^Switch Client/ });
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
  await expect(page.locator("tbody tr")).toHaveCount(1);

  await page.goto("/callsling");
  await pickerFor(page, "WB Roofing").selectOption({ label: "Trake Construction" });

  await expect(pickerFor(page, "WB Roofing")).toBeEnabled();
  await expect(pickerFor(page, "WB Roofing")).toHaveValue(CLIENT_IDS.trake);
  expect(backend.writes).toEqual([
    {
      table: "callsling_companies",
      method: "PATCH",
      filters: { campaign_id: "eq.13082531" },
      body: { client_id: CLIENT_IDS.trake },
    },
  ]);
  await shot(page, "2-relinked", rowFor(page, "WB Roofing"));

  // Through the switcher, without reloading the page.
  await switcher(page).click();
  await page.getByRole("menuitem", { name: /Trake Construction/ }).click();
  await expect(page.locator("h1")).toHaveText("Trake Construction");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr").first()).toContainText("+15550100301");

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
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr").first()).toContainText("+15550100302");
});

test("the health checks still show and refresh, and a new company appears as it calls", async ({
  page,
}) => {
  const backend = await signedInWith(page, deliveries.slice(0, 1));
  await page.goto("/callsling");

  await expect(page.getByText("Last delivery received 17 Oct, ")).toBeVisible();
  await expect(page.getByText("Signature key", { exact: true })).toBeVisible();
  await expect(page.getByText("API key", { exact: true })).toBeVisible();
  const deliveryRows = page
    .locator("section", { hasText: "Everything CallSling has sent" })
    .locator("li");
  await expect(deliveryRows).toHaveCount(1);
  await expect(companyRows(page)).toHaveCount(11);

  // CallSling sends a call from a company the app hasn't seen; the next refresh shows it.
  backend.tables.callsling_deliveries.unshift(
    fakeDelivery(
      "later",
      call(3, ["Fresh Paint Co", 50009], ["Fresh Paint Spring", 13099999]),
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
      filters: { campaign_id: "eq.13082339" },
      body: { client_id: null },
    },
  ]);
});
