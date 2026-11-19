// #68: CallSling's history in the app. Calls read from CallSling's API show in a Client's view
// beside the webhook's, found through their tracking number's company; a call both feeds hold
// shows once, as the API has it, with the webhook's version kept; "Where this comes from" counts
// calls per feed; and a call on an Inactive number waits in Unassigned. Screenshots go to
// .scratch/leads-dashboard/screens/68/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import {
  CLIENT_IDS,
  E2E_NOW,
  fakeApiRow,
  fakeCall,
  fakeDelivery,
  signedInWith,
  type FakeApiRow,
  type FakeNumber,
} from "./fake-backend";
import { leadPanel, leadRows, screenshots } from "./helpers";

const shot = screenshots(68);

// Anderson Plumbing's number, on a Central campaign, and a number on an Inactive campaign whose
// company is gone.
const ANDERSON = "42140";
const numbers: FakeNumber[] = [
  { tracking_number_id: "70050", phone_number: "+15550100850", company_id: ANDERSON, source: null },
  { tracking_number_id: "70051", phone_number: "+15550100851", company_id: null, source: null },
];
const reference: FakeApiRow[] = [
  fakeApiRow("tn-50", "tracking_number", "70050", {
    campaign_id: "13080964",
    company_id: ANDERSON,
    tracking_number_id: "70050",
    tracking_phone_number: "+15550100850",
    number_status: "Active",
  }),
  fakeApiRow("tn-51", "tracking_number", "70051", {
    campaign_id: "13000001",
    company_id: null,
    tracking_number_id: "70051",
    tracking_phone_number: "+15550100851",
    number_status: "Inactive",
  }),
  fakeApiRow("camp-1", "campaign", "13080964", {
    campaign_id: "13080964",
    company_id: ANDERSON,
    campaign_name: "Anderson Plumbing",
    status: "active",
    time_zone: "US/Central",
  }),
  fakeApiRow("camp-2", "campaign", "13000001", {
    campaign_id: "13000001",
    company_id: "0",
    campaign_name: "Old campaign",
    status: "inactive",
    time_zone: "US/Central",
  }),
];

// A row of `all-calls`, made up: no direction, company or campaign, and a Central wall time.
function apiCall(
  id: number,
  caller: string,
  callDate: string,
  extra: Record<string, unknown> = {},
) {
  return fakeApiRow(`api-${id}`, "call", String(id), {
    call_id: id,
    caller_phone_number: caller,
    call_duration: 0,
    call_date: callDate,
    call_status: "Missed",
    caller_city: "Dallas",
    caller_country: "US",
    caller_state: "TX",
    recording_url: "",
    tracking_phone_number: "+15550100850",
    tracking_number_id: 70050,
    ...extra,
  });
}

const FIRST = "+15550100501";
const SECOND = "+15550100502";
const apiRows = [
  ...reference,
  // FIRST called last November, before the webhook was set up, and again on Oct 15.
  apiCall(504, FIRST, "2025-11-20 09:15:00"),
  apiCall(501, FIRST, "2026-10-15 10:00:00"),
  // The webhook said completed, 25 s; the API says Missed, 0 s (as call 43338422 did, #24).
  apiCall(502, SECOND, "2026-10-18 11:59:35"),
  apiCall(503, "+15550100503", "2026-10-16 08:00:00", {
    tracking_phone_number: "+15550100851",
    tracking_number_id: 70051,
  }),
];
const webhook = fakeDelivery(
  "d502",
  {
    ...fakeCall(502, ["Anderson Plumbing", 42140], ["Anderson Plumbing", 13080964], {
      caller_phone_number: SECOND,
      call_status: "completed",
      call_duration: 25,
      tracking_phone_number: "+15550100850",
      tracking_number_id: 70050,
    }),
    timestamp: Math.round(E2E_NOW.getTime() / 1000) - 2 * 86_400,
  },
  "2026-10-18T17:00:01Z",
);

async function open(page: Page) {
  await signedInWith(page, [webhook], { callsling_numbers: numbers, callsling_api_rows: apiRows });
  await page.goto(`/clients/${CLIENT_IDS.anderson}`);
  await expect(page.locator("h1")).toHaveText("Anderson Plumbing");
}

test("a Client's view shows calls read from CallSling's API, back to before the webhook", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await open(page);

  const rows = leadRows(page);
  await expect(rows).toHaveCount(2);
  // Call 502 shows as the API has it: missed, so its caller was never reached.
  await expect(rows.nth(0)).toContainText("(555) 010-0502");
  await expect(rows.nth(0)).toContainText("Never reached");
  // FIRST's call of last November is theirs too, read in the campaign's Central time.
  await expect(rows.nth(1)).toContainText("(555) 010-0501");
  await expect(rows.nth(1)).toContainText("Called 2 times since Nov 20");

  // The thread runs oldest first (#174).
  await rows.nth(1).click();
  const calls = leadPanel(page).getByRole("listitem");
  await expect(calls).toHaveCount(2);
  await expect(calls.nth(0)).toContainText("Nov 20, 9:15 AM");
  await expect(calls.nth(1)).toContainText("Oct 15, 10:00 AM");

  // Where the calls come from, on the Client's CallSling page since #174: each feed's calls, the
  // one in both counted in each.
  await page.getByRole("navigation").getByRole("link", { name: "CallSling" }).click();
  await expect(page.getByText("1 call came in through CallSling's webhook.")).toBeVisible();
  await expect(
    page.getByText("3 calls were read from CallSling's API for the history copy."),
  ).toBeVisible();
  await expect(page.getByText("A call or text that came through more than one")).toBeVisible();
  await shot(page, "1-client-view", page.getByText("1 call came in"));
});

test("a call both feeds hold shows once, as the API has it, with the webhook's version kept", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1300 });
  await open(page);

  await leadRows(page).filter({ hasText: "(555) 010-0502" }).click();
  const call = leadPanel(page).getByRole("listitem");
  await expect(call).toHaveCount(1);
  await expect(call).toContainText("Missed");
  await call.getByText("Everything CallSling sent").click();
  await expect(call).toContainText("Shown · CallSling's API, history copy · read Oct 20, 1:08 PM");
  await expect(call).toContainText("CallSling's webhook · received Oct 18, 12:00 PM");
  await expect(call).toContainText("call.call_status");
  await shot(page, "2-both-feeds", call);
});

test("a call on an Inactive number waits in Unassigned", async ({ page }) => {
  await signedInWith(page, [webhook], { callsling_numbers: numbers, callsling_api_rows: apiRows });
  await page.goto("/unassigned");

  const row = page.getByRole("row").filter({ hasText: "+15550100503" });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Old campaign");
  await expect(row).toContainText("No company");
  await shot(page, "3-unassigned");
});
