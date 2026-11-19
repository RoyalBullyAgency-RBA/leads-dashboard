// #225: calls from a copy another app read from CallSling's API (Oak Point's 2025 calls, from
// reports.royalbully.com) show in a Client's view like the history's, counted under their own
// feed, and a number given the Client's company shows in its History. Every value is made up.
// Screenshots go to .scratch/leads-dashboard/screens/225/ for the ticket.
import { expect, test } from "@playwright/test";
import { CLIENT_IDS, fakeApiRow, signedInWith, type FakeNumber } from "./fake-backend";
import { leadPanel, leadRows, screenshots } from "./helpers";

const shot = screenshots(225);

// Anderson Plumbing's company, linked to it in the fake backend. A Client's Leads are the callers of
// the last 30 days, so the copy's old call shows under a caller who called again since.
const ANDERSON = "42140";
const numbers: FakeNumber[] = [
  { tracking_number_id: "70060", phone_number: "+15550100860", company_id: ANDERSON, source: null },
];

// A row of `all-calls`, its keys in jsonb's order as the copy keeps them.
function call(id: number, caller: string, callDate: string) {
  return {
    call_id: id,
    call_date: callDate,
    call_status: "completed",
    caller_city: "Dallas",
    caller_state: "TX",
    call_duration: 40,
    recording_url: "",
    caller_country: "US",
    tracking_number_id: 70060,
    caller_phone_number: caller,
    tracking_phone_number: "+15550100860",
  };
}
const COPY_READ = "2025-12-02T13:28:39Z";
const apiRows = [
  fakeApiRow("h-601", "call", "601", call(601, "+15550100601", "2026-10-15 09:15:00")),
  fakeApiRow(
    "o-601",
    "call",
    "601",
    call(601, "+15550100601", "2026-10-15 09:15:00"),
    "oak-point-copy",
    COPY_READ,
  ),
  fakeApiRow(
    "o-602",
    "call",
    "602",
    call(602, "+15550100601", "2025-01-05 07:39:26"),
    "oak-point-copy",
    COPY_READ,
  ),
];

test.use({ timezoneId: "America/Chicago" });

test("a Client's view shows the copy's calls, back to January 2025, under their own feed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await signedInWith(page, [], { callsling_numbers: numbers, callsling_api_rows: apiRows });
  await page.goto(`/clients/${CLIENT_IDS.anderson}`);
  await expect(page.locator("h1")).toHaveText("Anderson Plumbing");

  // One caller, who first called in January 2025, from the copy alone.
  const rows = leadRows(page);
  await expect(rows).toHaveCount(1);
  await expect(rows.nth(0)).toContainText("Called 2 times since Jan 5");
  await expect(
    page.getByText(
      "2 calls were read from CallSling's API by reports.royalbully.com, in Oak Point's copy.",
    ),
  ).toBeVisible();
  await expect(
    page.getByText(/^1 call were read from CallSling's API for the history copy/),
  ).toBeVisible();
  await shot(page, "1-client-view", page.getByText("in Oak Point's copy"));

  await rows.nth(0).click();
  const calls = leadPanel(page).getByRole("listitem");
  await expect(calls).toHaveCount(2);
  await expect(calls.nth(1)).toContainText("Jan 5, 7:39 AM");
  const version = calls.nth(0);
  await version.getByText("Everything CallSling sent").click();
  await expect(version).toContainText(
    "Shown · CallSling's API, history copy · read Oct 20, 1:08 PM",
  );
  await expect(version).toContainText(
    "CallSling's API, Oak Point copy from reports.royalbully.com · read Dec 2, 7:28 AM",
  );
  await shot(page, "2-both-feeds", version);
});

test("a number given the Client's company shows in its History", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await signedInWith(page, [], {
    config_changes: [
      {
        id: 1,
        client_id: CLIENT_IDS.anderson,
        table_name: "callsling_numbers",
        row_id: "70060",
        field: "callsling_number",
        change: "added",
        before: null,
        after: "+15550100860 (Number 70060)",
        changed_by: null,
        changed_at: "2026-11-20T18:00:00Z",
      },
    ],
  });
  await page.goto(`/clients/${CLIENT_IDS.anderson}/config`);
  const history = page.getByRole("region", { name: "History" });
  await expect(history.getByRole("listitem")).toHaveText([
    /CallSling number added: \+15550100860 \(Number 70060\)/,
  ]);
  await shot(page, "3-history", history);
});
