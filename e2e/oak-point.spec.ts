// #225: calls from a copy another app read from CallSling's API (Oak Point's 2025 calls, from
// reports.royalbully.com) show in a Client's view like the history's, counted under their own
// feed, and a number given the Client's company shows in its History. Every value is made up.
// Screenshots go to .scratch/leads-dashboard/screens/225/ for the ticket.
import { expect, test } from "@playwright/test";
import {
  CLIENT_IDS,
  fakeApiRow,
  seededClients,
  seededCompanies,
  signedInWith,
  type FakeNumber,
} from "./fake-backend";
import { leadPanel, leadRows, screenshots, switcher, switcherOption } from "./helpers";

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

  await rows.nth(0).click();
  const calls = leadPanel(page).getByRole("listitem");
  await expect(calls).toHaveCount(2);
  // The thread runs oldest first since #174.
  await expect(calls.nth(0)).toContainText("Jan 5, 7:39 AM");
  const version = calls.nth(1);
  await version.getByText("Everything CallSling sent").click();
  await expect(version).toContainText(
    "Shown · CallSling's API, history copy · read Oct 20, 1:08 PM",
  );
  await expect(version).toContainText(
    "CallSling's API, Oak Point copy from reports.royalbully.com · read Dec 2, 7:28 AM",
  );
  await shot(page, "2-both-feeds", version);

  // What feeds the Client is on its CallSling page since #174.
  await page.getByRole("navigation").getByRole("link", { name: "CallSling" }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${CLIENT_IDS.anderson}/callsling$`));
  await expect(
    page.getByText(
      "2 calls were read from CallSling's API by reports.royalbully.com, in Oak Point's copy.",
    ),
  ).toBeVisible();
  await expect(
    page.getByText(/^1 call were read from CallSling's API for the history copy/),
  ).toBeVisible();
  await shot(page, "1-client-view", page.getByText("in Oak Point's copy"));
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

// Review 1 of #239 (F1, F3): a Client whose calls all came from the copy, the newest a year ago,
// as Oak Point's will be once loaded. Its name, company, number and callers are made up.
test("a Client whose calls are all from 2025 is in the switcher, and its calls are found by range", async ({
  page,
}) => {
  const oakPoint = "c0000000-0000-4000-8000-000000000225";
  const company = "99225";
  const number = "99226";
  const copyCall = (id: number, caller: string, callDate: string, status = "completed") =>
    fakeApiRow(
      `o-${id}`,
      "call",
      String(id),
      {
        ...call(id, caller, callDate),
        call_status: status,
        tracking_number_id: Number(number),
        tracking_phone_number: "+15550100225",
      },
      "oak-point-copy",
      COPY_READ,
    );
  await page.setViewportSize({ width: 1440, height: 1100 });
  await signedInWith(page, [], {
    clients: [
      ...seededClients(),
      {
        id: oakPoint,
        name: "Oak Point HVAC",
        flag: null,
        active: true,
        trade: null,
        service_area: null,
        owner_name: null,
        created_at: "2026-11-19T12:00:00Z",
        jobs_crm: null,
        jobs_intake: "unknown",
        jobs_access: "none",
      },
    ],
    callsling_companies: [
      ...seededCompanies(),
      {
        company_id: company,
        company_name: "Oak Point HVAC",
        campaign_id: null,
        campaign_name: null,
        client_id: oakPoint,
      },
    ],
    callsling_numbers: [
      {
        tracking_number_id: number,
        phone_number: "+15550100225",
        company_id: company,
        source: null,
      },
    ],
    callsling_api_rows: [
      copyCall(901, "+15550100901", "2025-01-05 07:39:26"),
      copyCall(902, "+15550100902", "2025-03-14 10:02:00", "missed"),
      copyCall(903, "+15550100901", "2025-06-30 16:45:10"),
      copyCall(904, "+15550100903", "2025-11-30 23:30:00", "missed"),
      copyCall(905, "+15550100904", "2025-12-01 08:15:00"),
    ],
  });
  await page.goto(`/clients/${CLIENT_IDS.anderson}`);
  await expect(page.locator("h1")).toHaveText("Anderson Plumbing");

  await switcher(page).click();
  const item = switcherOption(page, /Oak Point HVAC/);
  await expect(item).toBeVisible();
  await shot(page, "4-switcher-open");
  await item.click();
  await expect(page).toHaveURL(new RegExp(`/clients/${oakPoint}$`));
  await expect(page.locator("h1")).toHaveText("Oak Point HVAC");

  // As it opens: the last 30 days, with nobody in them, and where its calls are.
  const list = page.getByRole("region", { name: "Leads", exact: true });
  await expect(list).toContainText("Nobody called or texted in the last 30 days.");
  await expect(list).toContainText(
    "The app holds 5 calls and texts for it, from Jan 5, 2025 to Dec 1, 2025.",
  );
  await shot(page, "5-opens");

  await list.getByRole("link", { name: "Show them" }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${oakPoint}[?]from=2025-01-05&to=2025-12-01$`));
  await expect(page.getByText("Its Leads, Jan 5, 2025 – Dec 1, 2025")).toBeVisible();
  // Every week of the range, back to January's.
  await expect(page.getByRole("region", { name: "Calls per week" })).toContainText(
    "49 weeks to Dec 1, 2025",
  );
  const rows = leadRows(page);
  await expect(rows).toHaveCount(4);
  // Latest first; 11:30 PM Central on Nov 30 is Nov 30, though December in UTC.
  await expect(rows.nth(0)).toContainText("latest Dec 1");
  await expect(rows.nth(1)).toContainText("latest Nov 30");
  await expect(rows.nth(2)).toContainText("latest Jun 30");
  await expect(rows.nth(3)).toContainText("latest Mar 14");
  await expect(rows.nth(2)).toContainText("Called 2 times since Jan 5");
  await expect(page.getByRole("button", { name: "People: 4, show them" })).toBeVisible();
  await shot(page, "6-range-2025");

  // A narrower range, from its own dates; then back to the last 30 days.
  await page.getByLabel("From", { exact: true }).fill("2025-06-01");
  await expect(page).toHaveURL(/from=2025-06-01&to=2025-12-01/);
  await expect(rows).toHaveCount(3);
  await page.getByRole("button", { name: "Last 30 days" }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${oakPoint}$`));
  await expect(list).toContainText("Nobody called or texted in the last 30 days.");

  // Review 2 of #239, F6: the 49-week range's last bar focused, then Back to the 26 weeks.
  await page.getByRole("link", { name: "Show them" }).click();
  const chart = page.getByRole("region", { name: "Calls per week" });
  await chart.getByRole("button", { name: /^Week of Dec 1, 2025:/ }).focus();
  await expect(chart).toContainText("calls, week of Dec 1, 2025");
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/clients/${oakPoint}$`));
  await expect(list).toContainText("Nobody called or texted in the last 30 days.");
  await expect(chart.getByRole("button")).toHaveCount(26);

  // Review 2 of #239, F5: a range that's no days at all opens the last 30 days.
  await page.goto(`/clients/${oakPoint}?from=2025-13-01&to=2025-12-01`);
  await expect(page.locator("h1")).toHaveText("Oak Point HVAC");
  await expect(list).toContainText("Nobody called or texted in the last 30 days.");
});
