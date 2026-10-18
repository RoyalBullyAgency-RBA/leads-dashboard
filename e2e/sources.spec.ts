// #32: Source labels typed in on the CallSling page, a Client's Messages filtered by Source, and
// its Channels panel. Screenshots go to .scratch/leads-dashboard/screens/32/ for the ticket.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { CLIENT_IDS, fakeDelivery, signedInWith, type FakeNumber } from "./fake-backend";

// A call in the shape of the real `user.call` delivery of 2026-10-17, with made-up numbers.
function call(id: number, numberId: number, company: [string, number], campaign: [string, number]) {
  return {
    event: "user.call",
    timestamp: 1792254678 - id * 3600,
    call: {
      call_id: id,
      call_duration: 95,
      caller_phone_number: `+1555010040${id}`,
      call_date: "2026-10-17 12:31:09",
      call_status: "completed",
      caller_city: null,
      caller_country: null,
      caller_state: null,
      direction: "Inbound",
      tracking_phone_number: `+155501008${numberId}`,
      recording_url: null,
      tracking_number_id: 70000 + numberId,
      company: { company_name: company[0], company_id: company[1] },
      campaign: { campaign_name: campaign[0], campaign_id: campaign[1] },
    },
  };
}

const WB_ROOFING: [[string, number], [string, number]] = [
  ["WB Roofing", 50001],
  ["WB Roofing", 13082531],
];
const ART_HVAC: [[string, number], [string, number]] = [
  ["Art Electric & HVAC", 50002],
  ["Art HVAC", 13082801],
];

// Flying Cow Roofing (WB Roofing) calls on two numbers, Art on one, and a company the table
// doesn't have yet on another.
const deliveries = [
  fakeDelivery("cow-1", call(1, 11, ...WB_ROOFING), "2026-10-17T15:31:20Z"),
  fakeDelivery("cow-2", call(2, 12, ...WB_ROOFING), "2026-10-17T14:31:20Z"),
  fakeDelivery("cow-3", call(3, 11, ...WB_ROOFING), "2026-10-17T13:31:20Z"),
  fakeDelivery("art", call(4, 13, ...ART_HVAC), "2026-10-17T12:31:20Z"),
  fakeDelivery(
    "new",
    call(5, 14, ["Fresh Paint Co", 50009], ["Fresh Paint Spring", 13099999]),
    "2026-10-17T11:31:20Z",
  ),
];

const label = (id: number, source: string | null): FakeNumber => ({
  tracking_number_id: String(70000 + id),
  phone_number: `+155501008${id}`,
  source,
});

// The page scrolls inside the shell, not the window: the shot is taken with `scrollTo` in view.
async function shot(page: Page, name: string, scrollTo?: Locator) {
  await scrollTo?.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300); // let colour transitions finish
  await page.screenshot({ path: `.scratch/leads-dashboard/screens/32/${name}.png` });
}

const numbersSection = (page: Page) => page.getByRole("region", { name: "Numbers" });
const sourceField = (page: Page, phone: string) =>
  page.getByRole("textbox", { name: `Source for ${phone}`, exact: true });
const numberRow = (page: Page, phone: string) =>
  numbersSection(page)
    .getByRole("listitem")
    .filter({ has: sourceField(page, phone) });
const chips = (page: Page) => page.getByRole("group", { name: "Sources" }).getByRole("button");
const chip = (page: Page, name: RegExp) =>
  page.getByRole("group", { name: "Sources" }).getByRole("button", { name });
const channels = (page: Page) => page.getByRole("region", { name: "Channels" });
const messageRows = (page: Page) => page.getByRole("table").first().locator("tbody tr");

test("numbers seen in deliveries are listed under their company, and a Source label saves", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1300 });
  const backend = await signedInWith(page, deliveries, {
    callsling_numbers: [label(13, "Main Number")],
  });
  await page.goto("/callsling");

  const section = numbersSection(page);
  await expect(section.getByRole("listitem")).toHaveCount(4);
  // Grouped by company, as the companies table names it, or CallSling for a new one.
  await expect(section.getByRole("heading", { level: 3 })).toHaveText([
    /Art Electric & HVAC/,
    /Flying Cow Roofing/,
    /Fresh Paint Co/,
  ]);
  await expect(sourceField(page, "+15550100813")).toHaveValue("Main Number");
  await expect(sourceField(page, "+15550100811")).toHaveValue("");
  await expect(numberRow(page, "+15550100811")).toContainText("2 calls");
  await shot(page, "1-numbers", section);

  await sourceField(page, "+15550100811").fill("AI Agent - FB");
  await numberRow(page, "+15550100811").getByRole("button", { name: "Save" }).click();

  await expect(numberRow(page, "+15550100811")).toContainText("Saved");
  expect(backend.writes).toEqual([
    {
      table: "callsling_numbers",
      method: "POST",
      filters: {},
      body: { tracking_number_id: "70011", phone_number: "+15550100811", source: "AI Agent - FB" },
    },
  ]);
  await shot(page, "2-label-saved", section);

  // The Client's view follows without a reload.
  await page.getByRole("button", { name: /^Switch Client/ }).click();
  await page.getByRole("menuitem", { name: /Flying Cow Roofing/ }).click();
  await expect(chip(page, /AI Agent - FB/)).toHaveText("AI Agent - FB2");
});

test("changing and clearing a saved label updates its row", async ({ page }) => {
  const backend = await signedInWith(page, deliveries, {
    callsling_numbers: [label(13, "Main Number")],
  });
  await page.goto("/callsling");

  await sourceField(page, "+15550100813").fill("");
  await sourceField(page, "+15550100813").press("Enter");

  await expect(numberRow(page, "+15550100813")).toContainText("Saved");
  await expect(sourceField(page, "+15550100813")).toHaveValue("");
  expect(backend.tables.callsling_numbers).toEqual([
    { tracking_number_id: "70013", phone_number: "+15550100813", source: null },
  ]);
});

test("a Client's view filters by Source, kept in the address", async ({ page }) => {
  await signedInWith(page, deliveries, { callsling_numbers: [label(11, "Google Organic")] });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}`);

  await expect(chips(page)).toHaveText(["All3", "Google Organic2", "+155501008121"]);
  await expect(chip(page, /^All/)).toHaveAttribute("aria-pressed", "true");
  await expect(messageRows(page)).toHaveCount(3);
  await shot(page, "3-source-chips");

  await chip(page, /Google Organic/).click();
  await expect(page).toHaveURL(/\?source=Google(\+|%20)Organic$/);
  await expect(chip(page, /Google Organic/)).toHaveAttribute("aria-pressed", "true");
  await expect(messageRows(page)).toHaveCount(2);
  await expect(messageRows(page).first()).toContainText("+15550100401");
  await shot(page, "4-filtered");

  // An unlabelled number is offered by its phone number.
  await chip(page, /\+15550100812/).click();
  await expect(messageRows(page)).toHaveCount(1);
  await expect(messageRows(page).first()).toContainText("+15550100402");

  await page.goBack();
  await expect(messageRows(page)).toHaveCount(2);
  await page.reload();
  await expect(chip(page, /Google Organic/)).toHaveAttribute("aria-pressed", "true");
  await expect(messageRows(page)).toHaveCount(2);
  await page.goBack();
  await expect(messageRows(page)).toHaveCount(3);
});

test("a Source the Client doesn't have shows all its Messages", async ({ page }) => {
  await signedInWith(page, deliveries);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}?source=Nowhere`);

  await expect(chip(page, /^All/)).toHaveAttribute("aria-pressed", "true");
  await expect(messageRows(page)).toHaveCount(3);
});

test("the Channels panel shows what feeds the Client, or says nothing does", async ({ page }) => {
  await signedInWith(page, deliveries, { callsling_numbers: [label(11, "Google Organic")] });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}`);

  const panel = channels(page);
  await expect(panel).toContainText("CallSling");
  await expect(panel).toContainText("Flying Cow Roofing");
  await expect(panel).toContainText("WB Roofing");
  await expect(panel).toContainText("+15550100811");
  await expect(panel).toContainText("Google Organic");
  await expect(panel).toContainText("+15550100812");
  await expect(panel).toContainText("No Source yet");
  await expect(panel.getByRole("textbox")).toHaveCount(0);
  await shot(page, "5-channels", panel);

  // A Message's details take the panel's place, so the list keeps its width.
  await messageRows(page).first().click();
  await expect(page.locator("aside")).toContainText("Everything CallSling sent");
  await expect(panel).toBeHidden();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(panel).toBeVisible();

  // Art Electric & HVAC: both its companies, one with no calls yet.
  await page.goto(`/clients/${CLIENT_IDS.art}`);
  await expect(channels(page)).toContainText("Art Electric & HVAC");
  await expect(channels(page)).toContainText("Art HVAC");
  await expect(channels(page)).toContainText("+15550100813");
  await expect(channels(page)).toContainText("No numbers seen yet");

  await page.goto(`/clients/${CLIENT_IDS.svi}`);
  await expect(channels(page)).toContainText("No Channels connected");
  await shot(page, "6-no-channels");
  await channels(page)
    .getByRole("link", { name: /CallSling page/ })
    .click();
  await expect(page.locator("h1")).toHaveText("CallSling");
});

test("on a phone, Source chips filter and the Channels panel shows", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedInWith(page, deliveries, { callsling_numbers: [label(11, "Google Organic")] });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}`);

  await expect(chips(page)).toHaveCount(3);
  await shot(page, "7-phone-chips");
  await chip(page, /Google Organic/).click();
  await expect(messageRows(page)).toHaveCount(2);
  await expect(page).toHaveURL(/\?source=/);

  await channels(page).scrollIntoViewIfNeeded();
  await expect(channels(page)).toBeInViewport();
  await expect(channels(page)).toContainText("Google Organic");
  await shot(page, "8-phone-channels", channels(page));
  // Nothing spills sideways.
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(390);
});

test("on a phone, a Source label still saves", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const backend = await signedInWith(page, deliveries);
  await page.goto("/callsling");

  await sourceField(page, "+15550100812").fill("Google GBP");
  await numberRow(page, "+15550100812").getByRole("button", { name: "Save" }).click();
  await expect(numberRow(page, "+15550100812")).toContainText("Saved");
  expect(backend.writes).toHaveLength(1);
  await shot(page, "9-phone-numbers", numberRow(page, "+15550100812"));
});
