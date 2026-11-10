// #70: texts in a Client's view, here read from CallSling's API (the webhook's are #174's). A
// person's texts and calls make one Lead; a text's body shows in the Lead's thread, with no reply
// action; the headline counts someone who only texted as Never reached (Stefan, #77); and "Where
// this comes from", on the Client's CallSling page since #174, counts texts per feed. Screenshots go to
// .scratch/leads-dashboard/screens/70/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import {
  CLIENT_IDS,
  fakeApiRow,
  signedInWith,
  type FakeApiRow,
  type FakeNumber,
} from "./fake-backend";
import { leadPanel, leadRows, screenshots } from "./helpers";

const shot = screenshots(70);

const ANDERSON = "42140";
const numbers: FakeNumber[] = [
  { tracking_number_id: "70050", phone_number: "+15550100850", company_id: ANDERSON, source: null },
];
const reference: FakeApiRow[] = [
  fakeApiRow("tn-50", "tracking_number", "70050", {
    campaign_id: "13080964",
    company_id: ANDERSON,
    tracking_number_id: "70050",
    tracking_phone_number: "+15550100850",
    number_status: "Active",
  }),
  fakeApiRow("camp-1", "campaign", "13080964", {
    campaign_id: "13080964",
    company_id: ANDERSON,
    campaign_name: "Anderson Plumbing",
    status: "active",
    time_zone: "US/Central",
  }),
];

// A row of `all-calls` or `all-text`, made up, on Anderson's number, at a Central wall time.
function apiCall(id: number, caller: string, callDate: string, status: string, seconds: number) {
  return fakeApiRow(`call-${id}`, "call", String(id), {
    call_id: id,
    caller_phone_number: caller,
    call_duration: seconds,
    call_date: callDate,
    call_status: status,
    recording_url: "",
    tracking_phone_number: "+15550100850",
    tracking_number_id: 70050,
  });
}

function apiText(
  id: number,
  sender: string,
  textDate: string,
  body: string,
  extra: Record<string, unknown> = {},
  feed: FakeApiRow["feed"] = "history",
) {
  return fakeApiRow(
    `text-${id}`,
    "text",
    String(id),
    {
      text_id: id,
      text_date: textDate,
      text_type: "Incoming",
      company_id: ANDERSON,
      campaign_id: "13080964",
      tracking_number_id: 70050,
      tracking_phone_number: "+15550100850",
      sender_phone_number: sender,
      sender_city: "Dallas",
      sender_state: "TX",
      sender_country: "US",
      text_body: body,
      ...extra,
    },
    feed,
  );
}

const CALLER = "+15550100601";
const TEXTER = "+15550100602";
const apiRows = [
  ...reference,
  // CALLER was answered on Oct 15, then texted on Oct 19: Needs follow-up (#174).
  apiCall(601, CALLER, "2026-10-15 10:00:00", "completed", 165),
  apiText(701, CALLER, "2026-10-19 09:00:00", "Following up on the quote for the water heater."),
  // TEXTER only texted, twice: Never reached.
  apiText(702, TEXTER, "2026-10-19 14:30:00", "Do you service tankless heaters?"),
  apiText(703, TEXTER, "2026-10-20 08:15:00", "Hello? Still need someone today.", {}, "sync"),
  // On no company's number, naming CallSling's company 0: waits in Unassigned.
  apiText(704, "+15550100603", "2026-10-18 12:00:00", "Wrong number", {
    company_id: "0",
    campaign_id: "0",
    tracking_number_id: 70099,
    tracking_phone_number: "+15550100899",
  }),
];

async function open(page: Page) {
  await signedInWith(page, [], { callsling_numbers: numbers, callsling_api_rows: apiRows });
  await page.goto(`/clients/${CLIENT_IDS.anderson}`);
  await expect(page.locator("h1")).toHaveText("Anderson Plumbing");
}

test("a Client's view lists texts with calls, and counts someone who only texted as never reached", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await open(page);

  const rows = leadRows(page);
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("(555) 010-0602");
  await expect(rows.nth(0)).toContainText("Never reached");
  await expect(rows.nth(0)).toContainText("Texted 2 times since Oct 19");
  await expect(rows.nth(1)).toContainText("(555) 010-0601");
  await expect(rows.nth(1)).toContainText("Needs follow-up");
  await expect(rows.nth(1)).toContainText(
    "Called once · texted once · last talked Oct 15 for 2:45",
  );

  const band = page.getByRole("region", { name: "Last 30 days" });
  await expect(band.getByRole("button", { name: "People: 2, show them" })).toBeVisible();
  await expect(band.getByRole("button", { name: "Never reached: 1, show them" })).toBeVisible();

  // Texts per feed, apart from calls, on the Client's CallSling page.
  await page.getByRole("navigation").getByRole("link", { name: "CallSling" }).click();
  await expect(page.getByText("0 calls came in through CallSling's webhook.")).toBeVisible();
  await expect(
    page.getByText("1 call and 2 texts were read from CallSling's API for the history copy."),
  ).toBeVisible();
  await expect(
    page.getByText("0 calls and 1 text were read from CallSling's API by the 15-minute sync."),
  ).toBeVisible();
  await shot(page, "1-client-view", page.getByText("1 call and 2 texts"));
});

test("a Lead shows each text's body, with no way to reply", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await open(page);

  await leadRows(page).filter({ hasText: "(555) 010-0601" }).click();
  const panel = leadPanel(page);
  // One thread, oldest first (#174): the call, then the text.
  const items = panel.getByRole("listitem");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText("Answered");
  await expect(items.nth(1)).toContainText("Text");
  await expect(items.nth(1)).toContainText("Following up on the quote for the water heater.");
  await expect(items.nth(1)).toContainText("Oct 19, 9:00 AM");
  await expect(panel.getByRole("button", { name: /reply/i })).toHaveCount(0);
  await expect(panel.getByRole("link", { name: /reply/i })).toHaveCount(0);

  await items.nth(1).getByText("Everything CallSling sent").click();
  await expect(items.nth(1)).toContainText("text_type");
  await shot(page, "2-text-in-lead", panel);

  await leadRows(page).filter({ hasText: "(555) 010-0602" }).click();
  await expect(panel.getByRole("listitem", { name: "Them, text" })).toHaveCount(2);
});

test("a text on no company's number waits in Unassigned", async ({ page }) => {
  await signedInWith(page, [], { callsling_numbers: numbers, callsling_api_rows: apiRows });
  await page.goto("/unassigned");

  const row = page.getByRole("row").filter({ hasText: "+15550100603" });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Text · Incoming");
  await row.click();
  await expect(page.getByText("Wrong number").first()).toBeVisible();
  await shot(page, "3-unassigned");
});
