// #51: a Client's view opens on its Leads (variant F of #39): the headline band, the analytics,
// the list of Leads with its tabs, a Lead with every call, the Source filter, and where the calls
// come from. Screenshots go to .scratch/leads-dashboard/screens/51/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import {
  CLIENT_IDS,
  E2E_NOW,
  FLYING_COW_CALLSLING,
  fakeCall,
  fakeDelivery,
  signedInWith,
  type FakeNumber,
  type FakeWhereShown,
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
// months ago, missed this morning (Follow-up). C: missed once (Never reached). D: answered on the
// unlabelled number (Reached). E: only called 40 days ago, so not in the period.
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

// 70011 is shown on the Client's Google Business Profile, its Source (#112).
const numbers: FakeNumber[] = [{ tracking_number_id: "70011", phone_number: "+15550100811" }];
const whereShown: FakeWhereShown[] = [
  {
    id: "shown-70011",
    tracking_number_id: "70011",
    kind: "google_business_profile",
    domain_id: null,
    note: null,
  },
];

const shot = screenshots(51);
const band = (page: Page) => page.getByRole("region", { name: "Last 30 days" });
const tile = (page: Page, label: string) =>
  band(page).getByRole("group", { name: label, exact: true });
const list = (page: Page) => page.getByRole("region", { name: "Leads", exact: true });
const sources = (page: Page) => page.getByRole("group", { name: "Sources" });
const tab = (page: Page, name: RegExp) => list(page).getByRole("tab", { name });

async function open(page: Page, search = "") {
  await signedInWith(page, deliveries, { callsling_numbers: numbers, where_shown: whereShown });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}${search}`);
  await expect(page.locator("h1")).toHaveText("Flying Cow Roofing");
}

test("a Client's view opens on how its callers were handled, the last 30 days", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await open(page);

  await expect(page.locator("header").first()).toContainText(
    "Its Leads, the last 30 days · CallSling: Flying Cow Roofing",
  );
  await expect(tile(page, "People who called or texted")).toHaveText(
    "People who called or texted43 of them new",
  );
  await expect(tile(page, "Reached")).toContainText("2");
  await expect(tile(page, "Follow-ups")).toContainText("1");
  await expect(tile(page, "Never reached")).toHaveText("Never reached125% · not one answered call");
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

  // Latest call first, under a heading per Central day, each row saying what happened.
  await expect(list(page).getByRole("heading", { level: 3 })).toHaveText([
    "Tuesday, October 20 · 1",
    "Monday, October 19 · 1",
    "Sunday, October 18 · 1",
    "Saturday, October 17 · 1",
  ]);
  await expect(rows(page)).toHaveCount(4);
  await expect(rows(page).nth(0)).toContainText("(555) 010-0402");
  await expect(rows(page).nth(0)).toContainText("Follow-up");
  await expect(rows(page).nth(0)).toContainText(
    "Called 2 times since Aug 21 · missed once, answered once · last talked Aug 21 for 1:30",
  );
  await expect(rows(page).nth(1)).toContainText("Never reached");
  await expect(rows(page).nth(1)).toContainText("Called once · missed once · never answered");
  await expect(rows(page).nth(2)).toContainText("+15550100812");
  await expect(rows(page).nth(3)).toContainText(
    "Called 3 times since Oct 11 · missed twice, answered once · last talked Oct 17 for 2:45",
  );
  // On a wide screen the latest Lead is open beside the list.
  await expect(lead(page)).toContainText("(555) 010-0402");
  await shot(page, "2-lead-list", list(page));

  // Where the calls come from, at the bottom: 8 calls, A's sent twice counted once.
  await expect(page.getByText("8 calls came in through CallSling's webhook.")).toBeVisible();
  await expect(page.getByText("No Source yet")).toBeVisible();
  await shot(page, "3-where-from", page.getByText("8 calls came in"));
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
  const calls = lead(page).getByRole("listitem");
  await expect(calls).toHaveCount(2);
  await expect(calls.nth(0)).toHaveText(/^Answered\(Completed\)0:00Oct 19, 12:00 PM/);
  await expect(calls.nth(1)).toHaveText(/^Answered\(Completed\)Oct 18, 12:00 PM/);
});

test("the New leads and Follow-ups tabs narrow the list, kept in the address", async ({ page }) => {
  await open(page);

  await expect(tab(page, /All leads/)).toHaveText("All leads 4");
  await tab(page, /New leads/).click();
  await expect(page).toHaveURL(/\?tab=new$/);
  await expect(tab(page, /New leads/)).toHaveAttribute("aria-selected", "true");
  await expect(rows(page)).toHaveCount(3);
  await expect(list(page)).not.toContainText("(555) 010-0402");
  await shot(page, "4-new-leads", list(page));

  await tab(page, /Follow-ups/).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("(555) 010-0402");
  await shot(page, "4b-follow-ups", list(page));

  await page.goBack();
  await expect(rows(page)).toHaveCount(3);
  await tab(page, /All leads/).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${CLIENT_IDS.flyingCow}$`));
  await expect(rows(page)).toHaveCount(4);
});

test("a picked Lead shows every call, the slots to come, and each call's raw record", async ({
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
  const calls = panel.getByRole("listitem");
  await expect(calls).toHaveCount(3);
  await expect(calls.nth(0)).toContainText("Answered");
  await expect(calls.nth(0)).toContainText("2:45");
  await expect(calls.nth(0)).toContainText("Oct 17, 12:00 PM · Google Business Profile");
  await expect(calls.nth(1)).toContainText("Missed(No-answer)");
  await expect(panel.getByRole("link", { name: /Open recording in CallSling/ })).toHaveAttribute(
    "href",
    "https://callsling.com/recording-9001",
  );
  await shot(page, "5-lead");

  await calls.nth(0).getByText("Everything CallSling sent").click();
  await expect(calls.nth(0)).toContainText("call.tracking_number_id");
  // A's answered call, sent twice: the newest delivery shown, the other kept, each labelled.
  await expect(calls.nth(0)).toContainText("Shown · CallSling's webhook · received");
  await expect(calls.nth(0).getByText(/^CallSling's webhook · received/)).toHaveCount(1);
  await shot(page, "6-raw-record", calls.nth(0));

  await panel.getByRole("button", { name: "Hide all 3 calls" }).click();
  await expect(calls).toHaveCount(0);
  // The next Lead opens with its calls shown again.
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
  await expect(tile(page, "People who called or texted")).toHaveText(
    "People who called or texted32 of them new",
  );
  await expect(rows(page)).toHaveCount(3);
  await expect(list(page)).not.toContainText("+15550100812");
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

test("a Source or Lead the view doesn't know falls back to everyone", async ({ page }) => {
  await open(page, "?source=Nowhere&lead=%2B15559999999&tab=nonsense");

  await expect(sources(page).getByRole("button", { name: /All Sources/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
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

  await expect(tile(page, "People who called or texted")).toContainText("0");
  await expect(list(page)).toContainText("Nobody called in the last 30 days.");
});

test("a Client with nothing connected says so, with where to connect it", async ({ page }) => {
  await signedInWith(page, deliveries);
  await page.goto(`/clients/${CLIENT_IDS.svi}`);

  await expect(page.getByText("No Messages yet")).toBeVisible();
  await expect(page.getByText("No Channels connected")).toBeVisible();
  await shot(page, "11-nothing-connected");
  await page.getByRole("link", { name: "Connect one on the CallSling page" }).click();
  await expect(page.locator("h1")).toHaveText("CallSling");
});
