// #51, reworked by #174: a Client's view opens on its Leads: the headline band, the analytics, one
// row per person under the tabs All, Never reached, Needs follow-up and Reached, a Lead's thread,
// and the Source filter. Screenshots go to .scratch/leads-dashboard/screens/51/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import {
  CLIENT_IDS,
  E2E_NOW,
  FLYING_COW_CALLSLING,
  fakeCall,
  fakeDelivery,
  signedInWith,
  type FakeNumber,
} from "./fake-backend";
import { leadRows as rows, leadPanel as lead, screenshots } from "./helpers";

const DAY = 86_400;

let nextId = 1;
// A made-up Flying Cow call from `caller`, `daysAgo` before the tests' now, to tracking number 11
// (labelled) or 12 (not).
function call(
  caller: string,
  daysAgo: number,
  status: string,
  extra: Record<string, unknown> = {},
  number = 11,
) {
  const id = nextId++;
  const payload = fakeCall(id, ...FLYING_COW_CALLSLING, {
    caller_phone_number: caller,
    call_status: status,
    call_duration: status === "completed" ? 60 : null,
    tracking_phone_number: `+155501008${number}`,
    tracking_number_id: 70000 + number,
    ...extra,
  });
  const at = E2E_NOW.getTime() / 1000 - daysAgo * DAY;
  return fakeDelivery(`d${id}`, { ...payload, timestamp: Math.round(at) }, "2026-10-17T00:00:00Z");
}

const A = "+15550100401";
const B = "+15550100402";
const C = "+15550100403";
const D = "+15550100404";

const answered = call(A, 3, "completed", {
  call_duration: 165,
  recording_url: "https://callsling.com/recording-9001",
});
// A: missed twice, then answered (Reached); its answered call CallSling sent twice. B: reached two
// months ago, missed this morning (Needs follow-up). C: missed once (Never reached). D: answered on
// the unlabelled number (Reached). E: only called 40 days ago, so not in the period.
const deliveries = [
  call(A, 9, "missed"),
  call(A, 5, "no-answer"),
  answered,
  { ...answered, id: "again" },
  call(B, 60, "completed", { call_duration: 90 }),
  call(B, 0.2, "Missed"),
  call(C, 1, "missed"),
  call(D, 2, "completed", { call_duration: 75 }, 12),
  call("+15550100405", 40, "completed"),
];

const labels: FakeNumber[] = [
  { tracking_number_id: "70011", phone_number: "+15550100811", source: "Google Business Profile" },
];

const shot = screenshots(51);
const band = (page: Page) => page.getByRole("region", { name: "Last 30 days" });
// A state's number is a button that opens its tab; New is a plain number.
const tile = (page: Page, label: string, count: number) =>
  band(page).getByRole("button", { name: `${label}: ${count}, show them` });
const list = (page: Page) => page.getByRole("region", { name: "Leads", exact: true });
const sources = (page: Page) => page.getByRole("group", { name: "Sources" });
const tab = (page: Page, name: RegExp) => list(page).getByRole("tab", { name });

async function open(page: Page, search = "") {
  await signedInWith(page, deliveries, { callsling_numbers: labels });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}${search}`);
  await expect(page.locator("h1")).toHaveText("Flying Cow Roofing");
}

test("a Client's view opens on its people, the last 30 days", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await open(page);

  await expect(page.locator("header").first()).toContainText(
    "Its Leads, the last 30 days · CallSling: Flying Cow Roofing",
  );
  await expect(tile(page, "People", 4)).toBeVisible();
  await expect(band(page).getByRole("group", { name: "New" })).toHaveText(
    "New3first time in touch",
  );
  await expect(tile(page, "Never reached", 1)).toContainText("25% · no two-way contact");
  await expect(tile(page, "Needs follow-up", 1)).toBeVisible();
  await expect(tile(page, "Reached", 2)).toBeVisible();
  await expect(band(page)).toContainText(
    "A call or text back from the Client's own phone isn't seen.",
  );

  // People by Source: each Source with who was never reached.
  await expect(sources(page).getByRole("button")).toHaveText([
    "All Sources4 people",
    "Google Business Profile3 people1 never reached",
    "+155501008121 personeveryone reached",
  ]);
  await expect(page.getByRole("button", { name: "Week of Oct 19: 2 calls" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Week of Oct 12: 3 calls" })).toBeVisible();
  await shot(page, "1-band-and-analytics");

  // One row per person, latest contact first, each saying what happened.
  await expect(rows(page)).toHaveCount(4);
  await expect(rows(page).nth(0)).toContainText("(555) 010-0402");
  await expect(rows(page).nth(0)).toContainText("Needs follow-up");
  await expect(rows(page).nth(0)).toContainText("First Aug 21 · latest Oct 20");
  await expect(rows(page).nth(0)).not.toContainText("First time in touch");
  await expect(rows(page).nth(0)).toContainText(
    "Called 2 times since Aug 21 · missed once, answered once · last talked Aug 21 for 1:30",
  );
  await expect(rows(page).nth(1)).toContainText("Never reached");
  await expect(rows(page).nth(1)).toContainText("First time in touch");
  await expect(rows(page).nth(1)).toContainText("Called once · missed once · never answered");
  await expect(rows(page).nth(2)).toContainText("+15550100812");
  await expect(rows(page).nth(3)).toContainText(
    "Called 3 times since Oct 11 · missed twice, answered once · last talked Oct 17 for 2:45",
  );
  // On a wide screen the latest Lead is open beside the list.
  await expect(lead(page)).toContainText("(555) 010-0402");
  await expect(lead(page)).toContainText("May have been returned from the Client's own phone.");
  await shot(page, "2-lead-list", list(page));
  // What feeds the Client is on its CallSling page now (#174).
  await expect(page.getByRole("region", { name: "Where this comes from" })).toHaveCount(0);
});

// #155: a stored length of 0 is shown as 0:00; only a call with no length stored shows none.
test("a call of 0 seconds shows its length, and one with no length shows none", async ({
  page,
}) => {
  const caller = "+15550100406";
  await signedInWith(page, [
    call(caller, 1, "completed", { call_duration: 0 }),
    call(caller, 2, "completed", { call_duration: null }),
  ]);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}`);

  const row = rows(page).filter({ hasText: "(555) 010-0406" });
  await expect(row).toContainText("last talked Oct 19 for 0:00");
  await row.click();
  // Oldest first.
  const calls = lead(page).getByRole("listitem");
  await expect(calls).toHaveCount(2);
  await expect(calls.nth(0)).toContainText("Answered(Completed)Oct 18, 12:00 PM");
  await expect(calls.nth(1)).toContainText("Answered(Completed)0:00Oct 19, 12:00 PM");
});

// #174: each person in exactly one of the three, so their counts add up to All.
test("the tabs hold each person once, with counts that add up, kept in the address", async ({
  page,
}) => {
  await open(page);

  await expect(list(page).getByRole("tab")).toHaveText([
    "All 4",
    "Never reached 1",
    "Needs follow-up 1",
    "Reached 2",
  ]);
  await tab(page, /Needs follow-up/).click();
  await expect(page).toHaveURL(/\?tab=needs-follow-up$/);
  await expect(tab(page, /Needs follow-up/)).toHaveAttribute("aria-selected", "true");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("(555) 010-0402");
  await expect(list(page)).toContainText("May have been returned from the Client's own phone.");
  await shot(page, "4-needs-follow-up", list(page));

  await tab(page, /^Reached/).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(list(page)).not.toContainText("(555) 010-0402");

  await page.goBack();
  await expect(rows(page)).toHaveCount(1);
  await tab(page, /All/).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${CLIENT_IDS.flyingCow}$`));
  await expect(rows(page)).toHaveCount(4);

  // A number in the band opens its tab.
  await tile(page, "Never reached", 1).click();
  await expect(page).toHaveURL(/\?tab=never-reached$/);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("(555) 010-0403");
});

test("a picked Lead shows its calls as one thread, the slots to come, and each call's raw record", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1300 });
  await open(page);

  await rows(page).filter({ hasText: "(555) 010-0401" }).click();
  await expect(page).toHaveURL(/\?lead=%2B15550100401$/);
  const panel = lead(page);
  await expect(panel.getByRole("heading", { level: 2 })).toHaveText("(555) 010-0401");
  await expect(panel).toContainText("Reached");
  await expect(panel).toContainText("Outcome: not known yet");
  await expect(panel).toContainText("From the calls: not yet");
  // Oldest first, every one the person's.
  const calls = panel.getByRole("listitem");
  await expect(calls).toHaveCount(3);
  await expect(panel.getByRole("listitem", { name: "Them, call" })).toHaveCount(3);
  await expect(calls.nth(0)).toContainText("Missed");
  await expect(calls.nth(0)).toContainText("No answer.");
  await expect(calls.nth(1)).toContainText("Missed(No-answer)");
  await expect(calls.nth(2)).toContainText("Answered");
  await expect(calls.nth(2)).toContainText("2:45");
  await expect(calls.nth(2)).toContainText("Oct 17, 12:00 PM · Google Business Profile");
  await expect(panel.getByRole("link", { name: /Open recording in CallSling/ })).toHaveAttribute(
    "href",
    "https://callsling.com/recording-9001",
  );
  await shot(page, "5-lead");

  await calls.nth(2).getByText("Everything CallSling sent").click();
  await expect(calls.nth(2)).toContainText("call.tracking_number_id");
  // A's answered call, sent twice: the newest delivery shown, the other kept, each labelled.
  await expect(calls.nth(2)).toContainText("Shown · CallSling's webhook · received");
  await expect(calls.nth(2).getByText(/^CallSling's webhook · received/)).toHaveCount(1);
  await shot(page, "6-raw-record", calls.nth(2));

  await rows(page).filter({ hasText: "(555) 010-0403" }).click();
  await expect(lead(page).getByRole("listitem")).toHaveCount(1);
  await page.goBack();

  // The address keeps the Lead, so it can be sent to someone.
  await page.reload();
  await expect(lead(page).getByRole("heading", { level: 2 })).toHaveText("(555) 010-0401");
  await page.goBack();
  await expect(lead(page).getByRole("heading", { level: 2 })).toHaveText("(555) 010-0402");
});

test("picking a Source narrows the band and the list to its people", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await open(page);

  await sources(page)
    .getByRole("button", { name: /Google Business Profile/ })
    .click();
  await expect(page).toHaveURL(/\?source=Google(\+|%20)Business(\+|%20)Profile$/);
  await expect(
    sources(page).getByRole("button", { name: /Google Business Profile/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(band(page)).toContainText("Last 30 days · Google Business Profile");
  await expect(tile(page, "People", 3)).toBeVisible();
  await expect(band(page).getByRole("group", { name: "New" })).toContainText("2");
  await expect(rows(page)).toHaveCount(3);
  await expect(list(page)).not.toContainText("+15550100812");
  await expect(tab(page, /^Reached/)).toHaveText("Reached 1");
  // Every Source stays listed, so another can be picked.
  await expect(sources(page).getByRole("button")).toHaveCount(3);
  await shot(page, "7-source-picked");

  await sources(page)
    .getByRole("button", { name: /All Sources/ })
    .click();
  await expect(rows(page)).toHaveCount(4);
  await page.goBack();
  await expect(rows(page)).toHaveCount(3);
});

// Review 4 of #243, F8: a Lead's Source is its first Message's (#224, amended 2026-11-20, point 2),
// so the Client's callback from another tracking number doesn't move the row or the Source picker.
test("a Lead's Source is its first call's, not the Client's callback's", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1300 });
  const F = "+15550100406";
  const firstCall = call(F, 3, "missed");
  const callBack = call(
    "+15550100813",
    1,
    "completed",
    { direction: "Outbound", tracking_phone_number: F },
    13,
  );
  await signedInWith(page, [firstCall, callBack], {
    callsling_numbers: [
      ...labels,
      { tracking_number_id: "70013", phone_number: "+15550100813", source: "Google Ads" },
    ],
  });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}?lead=${encodeURIComponent(F)}`);
  await expect(rows(page)).toHaveCount(1);
  await expect(lead(page)).toContainText("Google Ads");
  await shot(page, "10-first-call-source");

  await expect(rows(page).nth(0)).toContainText("Google Business Profile");
  await expect(sources(page).getByRole("button")).toHaveText([
    "All Sources1 person",
    "Google Business Profile1 personeveryone reached",
  ]);
});

test("a Source, Lead or tab the view doesn't know falls back to everyone", async ({ page }) => {
  // tab=follow-ups was the old Follow-ups tab (#51); its links open All (#174).
  await open(page, "?source=Nowhere&lead=%2B15559999999&tab=follow-ups");

  await expect(sources(page).getByRole("button", { name: /All Sources/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(tab(page, /All/)).toHaveAttribute("aria-selected", "true");
  await expect(rows(page)).toHaveCount(4);
  await expect(lead(page)).toContainText("(555) 010-0402");
});

test("on a phone, a picked Lead covers the list and closes back to it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);

  await expect(rows(page)).toHaveCount(4);
  await expect(lead(page)).toBeHidden();
  await shot(page, "8-phone-band");
  await shot(page, "9-phone-list", list(page));

  await rows(page).filter({ hasText: "(555) 010-0403" }).click();
  await expect(lead(page)).toBeInViewport();
  await expect(lead(page)).toContainText("Never reached");
  await shot(page, "10-phone-lead");

  await lead(page).getByRole("button", { name: "Close" }).click();
  await expect(lead(page)).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/clients/${CLIENT_IDS.flyingCow}$`));
  // Nothing spills sideways.
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(390);
});

test("a Client with calls, but none in the last 30 days, says nobody called", async ({ page }) => {
  await signedInWith(page, [call("+15550100405", 40, "completed")]);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}`);

  await expect(tile(page, "People", 0)).toBeVisible();
  await expect(list(page)).toContainText("Nobody called or texted in the last 30 days.");
});

// #174, story 9: a Client with no connection isn't in the switcher, but its address still opens it.
test("a Client with nothing connected says so, with where to connect it", async ({ page }) => {
  await signedInWith(page, deliveries);
  await page.goto(`/clients/${CLIENT_IDS.svi}`);

  await expect(page.locator("h1")).toHaveText("SVI Insurance Group");
  await expect(page.getByText("No Messages yet")).toBeVisible();
  await expect(page.getByText("No Channels connected")).toBeVisible();
  // No CallSling page in its menu while nothing is linked.
  await expect(page.getByRole("navigation").getByRole("link")).toHaveText([
    "Leads",
    "Activity",
    "Config",
  ]);
  await shot(page, "11-nothing-connected");
  await page.getByRole("link", { name: "Connect one on the CallSling page" }).click();
  await expect(page.locator("h1")).toHaveText("CallSling");
});
