// #174: a Client's Activity, beside Leads: every call and text by day, newest first, filtered by
// Channel and side, a Message opening its Lead's thread; the Client's own calls and texts through
// CallSling as its turns; and the Client's CallSling page. Screenshots go to
// .scratch/leads-dashboard/screens/174/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import {
  CLIENT_IDS,
  E2E_NOW,
  fakeCall,
  fakeDelivery,
  signedInWith,
  type FakeNumber,
} from "./fake-backend";
import { leadPanel, leadRows, screenshots } from "./helpers";

const shot = screenshots(174);
const DAY = 86_400;
const WB_ROOFING: [[string, number], [string, number]] = [
  ["Flying Cow Roofing", 43373],
  ["WB Roofing", 13082531],
];
const OURS = "+15550100811";
const OURS_TOO = "+15550100812";
const PERSON = "+15550100701";
const OTHER = "+15550100702";

const at = (daysAgo: number) => Math.round(E2E_NOW.getTime() / 1000 - daysAgo * DAY);

let nextId = 1;
function call(
  caller: string,
  daysAgo: number,
  status: string,
  direction = "Incoming",
  tracking: [string, number] = [OURS, 70011],
) {
  const id = nextId++;
  const payload = fakeCall(id, ...WB_ROOFING, {
    caller_phone_number: caller,
    call_status: status,
    call_duration: status === "completed" ? 60 : null,
    tracking_phone_number: tracking[0],
    tracking_number_id: tracking[1],
    direction,
  });
  return fakeDelivery(`d${id}`, { ...payload, timestamp: at(daysAgo) }, "2026-10-17T00:00:00Z");
}

// A text as the webhook delivers it (read 2026-11-10): no company, found through its number.
function text(person: string, daysAgo: number, body: string, direction: string) {
  const id = nextId++;
  return fakeDelivery(
    `t${id}`,
    {
      event: "user.text",
      timestamp: at(daysAgo),
      text: {
        direction,
        sender_phone_number: person,
        sms_id: 4800000 + id,
        text_body: body,
        text_date: "2026-10-19 09:00:00",
        text_id: null,
        tracking_number_id: "70011",
        tracking_phone_number: OURS,
      },
    },
    "2026-10-17T00:00:00Z",
  );
}

const numbers: FakeNumber[] = [
  { tracking_number_id: "70011", phone_number: OURS, company_id: "43373", source: "Google" },
  { tracking_number_id: "70012", phone_number: OURS_TOO, company_id: "43373", source: null },
];

// PERSON called and was missed, then the Client texted back through CallSling: Reached. OTHER
// texted and heard nothing: Never reached. A test call between our own numbers joins no Lead.
const deliveries = [
  call(PERSON, 2, "missed"),
  text(PERSON, 1.5, "Sorry we missed you, can we call at 3?", "outbound"),
  text(OTHER, 1, "Do you fix hail damage?", "Incoming"),
  call(OURS, 0.5, "completed", "Outbound", [OURS_TOO, 70012]),
];

async function open(page: Page, path = "/activity") {
  await signedInWith(page, deliveries, { callsling_numbers: numbers });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}${path}`);
  await expect(page.locator("h1")).toHaveText("Flying Cow Roofing");
}

const activity = (page: Page) => page.getByRole("region", { name: "Activity" });
const items = (page: Page) => activity(page).getByRole("listitem");

test("Activity lists every call and text by day, newest first, the Client's turns too", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await open(page);

  await expect(page.getByRole("navigation").getByRole("link", { name: "Activity" })).toHaveClass(
    /bg-zinc-900/,
  );
  await expect(items(page)).toHaveCount(4);
  await expect(items(page).nth(0)).toContainText("No Lead");
  await expect(items(page).nth(0)).toContainText("From the Client");
  await expect(items(page).nth(1)).toContainText("(555) 010-0702");
  await expect(items(page).nth(1)).toContainText("Do you fix hail damage?");
  await expect(items(page).nth(2)).toContainText("(555) 010-0701");
  await expect(items(page).nth(2)).toContainText("From the Client");
  await expect(items(page).nth(3)).toContainText("Missed");
  await shot(page, "2-activity");

  // By Channel, and by side, kept in the address.
  await activity(page).getByRole("group", { name: "Channel" }).getByText("Texts").click();
  await expect(page).toHaveURL(/channel=text/);
  await expect(items(page)).toHaveCount(2);
  await activity(page).getByRole("group", { name: "From" }).getByText("The Client").click();
  await expect(items(page)).toHaveCount(1);
  await expect(items(page).first()).toContainText("Sorry we missed you");
  await page.goBack();
  await expect(items(page)).toHaveCount(2);
});

test("picking a Message in Activity opens its Lead's thread on Leads", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await open(page);

  await items(page).nth(2).getByRole("button").click();
  await expect(page).toHaveURL(
    new RegExp(`/clients/${CLIENT_IDS.flyingCow}\\?lead=%2B15550100701$`),
  );
  const panel = leadPanel(page);
  await expect(panel.getByRole("heading", { level: 2 })).toHaveText("(555) 010-0701");
  // A missed call, then a text back from the Client: Reached.
  await expect(panel).toContainText("Reached");
  const turns = panel.getByRole("listitem");
  await expect(turns).toHaveCount(2);
  await expect(turns.nth(0)).toHaveAccessibleName("Them, call");
  await expect(turns.nth(1)).toHaveAccessibleName("The Client, text");
  await expect(turns.nth(1)).toContainText("Sorry we missed you, can we call at 3?");
  await shot(page, "3-thread", turns.nth(1));

  // The test call between our own numbers made no Lead.
  await expect(leadRows(page)).toHaveCount(2);
  await expect(page.getByRole("tab", { name: /^Reached/ })).toHaveText("Reached 1");
  await expect(page.getByRole("tab", { name: /^Never reached/ })).toHaveText("Never reached 1");
});

test("the Source filter is shared between Leads and Activity", async ({ page }) => {
  await open(page, "?source=Google");

  await expect(leadRows(page)).toHaveCount(2);
  await page.getByRole("navigation").getByRole("link", { name: "Activity" }).click();
  await expect(page).toHaveURL(/\/activity\?source=Google$/);
  // The test call went out on our other number, whose Source is itself.
  await expect(items(page)).toHaveCount(3);
  await page.getByRole("navigation").getByRole("link", { name: "Leads" }).click();
  await expect(page).toHaveURL(/\?source=Google$/);
  await expect(leadRows(page)).toHaveCount(2);
});

// Review 1 of #181, F1: Activity filters by each Message's own Source, so a Source only a Message
// with no Lead has can be picked and opened from the address.
test("Activity filters by a Source only a Message with no Lead has", async ({ page }) => {
  await open(page, `/activity?source=${encodeURIComponent(OURS_TOO)}`);

  await expect(items(page)).toHaveCount(1);
  await expect(items(page).first()).toContainText("No Lead");
  const sources = page.getByRole("group", { name: "Sources" });
  await expect(sources.getByRole("button")).toHaveCount(3);
  await expect(sources.getByRole("button", { name: /^\+15550100812/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(sources.getByRole("button", { name: /^Google/ })).toContainText("3 calls and texts");

  await sources.getByRole("button", { name: /^All Sources/ }).click();
  await expect(items(page)).toHaveCount(4);
  await sources.getByRole("button", { name: /^\+15550100812/ }).click();
  await expect(page).toHaveURL(/\/activity\?source=%2B15550100812$/);
  await expect(items(page)).toHaveCount(1);
});

test("the Client's CallSling page shows what feeds it and its Messages as CallSling sent them", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await open(page, "");
  await page.getByRole("navigation").getByRole("link", { name: "CallSling" }).click();

  await expect(page).toHaveURL(new RegExp(`/clients/${CLIENT_IDS.flyingCow}/callsling$`));
  await expect(page.getByRole("region", { name: "Where this comes from" })).toContainText(
    "2 calls and 2 texts came in through CallSling's webhook.",
  );
  await expect(page.locator("tbody tr")).toHaveCount(4);
  await shot(page, "4-callsling-page");

  // Config opens the Client's config page in the agency view.
  await page.getByRole("navigation").getByRole("link", { name: "Config" }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${CLIENT_IDS.flyingCow}/config$`));
});
