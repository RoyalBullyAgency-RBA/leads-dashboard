// #28: Clients, the Client switcher and a Client's view, over stored CallSling calls (#23), with
// the details alongside. Screenshots go to .scratch/leads-dashboard/screens/28/ for the ticket.
import { expect, test } from "@playwright/test";
import {
  CLIENT_IDS,
  FLYING_COW_CALLSLING,
  fakeDelivery,
  seededClients,
  signedInWith,
} from "./fake-backend";
import {
  leadRows,
  leadPanel,
  screenshots,
  switcher,
  switcherOption,
  switcherOptions,
} from "./helpers";

// The real `user.call` delivery of 2026-10-17 as stored, with the other party's number replaced.
const realCall = {
  event: "user.call",
  timestamp: 1792254678,
  call: {
    call_id: 43335931,
    call_duration: null,
    caller_phone_number: "+15550100148",
    call_date: "2026-10-17 12:31:09",
    call_status: "completed",
    caller_city: null,
    caller_country: null,
    caller_state: null,
    direction: "Outbound",
    tracking_phone_number: "+19728469992",
    recording_url: "https://callsling.com/recording-43335931",
    tracking_number_id: 20165050,
    company: { company_name: "RoyalBully Agency", company_id: 36147 },
    campaign: { campaign_name: "RoyalBully Agency", campaign_id: 13074392 },
  },
};

const realDelivery = fakeDelivery("real", realCall, "2026-10-17T16:31:19.916Z");

function madeUpCall(id: number, company: [string, number], campaign: [string, number], extra = {}) {
  return {
    ...realCall,
    timestamp: realCall.timestamp - id * 3600,
    call: {
      ...realCall.call,
      call_id: id,
      direction: "Inbound",
      caller_phone_number: `+1555010020${id}`,
      tracking_phone_number: `+1555010090${id}`,
      company: { company_name: company[0], company_id: company[1] },
      campaign: { campaign_name: campaign[0], campaign_id: campaign[1] },
      ...extra,
    },
  };
}

// CallSling companies by their company and campaign IDs (supabase/migrations/*_clients.sql and
// *_by_company_id.sql).
const ART_ELECTRIC: [[string, number], [string, number]] = [
  ["Art Electric & HVAC", 43545],
  ["Art Electric & HVAC", 13082737],
];
const ART_HVAC: [[string, number], [string, number]] = [
  ["Art Electric & HVAC", 43605],
  ["Art HVAC", 13082801],
];

// Calls from three Clients, one company no link claims, and a delivery the app can't read.
const mixed = [
  realDelivery,
  fakeDelivery(
    "cow",
    madeUpCall(1, ...FLYING_COW_CALLSLING, { call_duration: 184 }),
    "2026-10-17T15:31:20Z",
  ),
  fakeDelivery("art-1", madeUpCall(2, ...ART_ELECTRIC), "2026-10-17T14:31:20Z"),
  fakeDelivery(
    "art-2",
    madeUpCall(3, ...ART_HVAC, { call_status: "no-answer" }),
    "2026-10-17T13:31:20Z",
  ),
  fakeDelivery(
    "stray",
    madeUpCall(4, ["Someone new", 50003], ["New campaign", 999]),
    "2026-10-17T12:31:20Z",
  ),
  fakeDelivery(
    "text",
    { event: "user.sms", timestamp: 1792200000, sms: { body: "Made-up text" } },
    "2026-10-17T01:20:00Z",
  ),
];

const shot = screenshots(28);

test("signing in lands on the agency Clients list, with each Client's CallSling and count", async ({
  page,
}) => {
  await signedInWith(page, mixed);
  await page.goto("/");

  await expect(page).toHaveURL(/\/clients$/);
  await expect(page.locator("h1")).toHaveText("Clients");
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(15);
  await expect(rows.first()).toContainText("Adventure Rhyme");

  const art = rows.filter({ hasText: "Art Electric & HVAC" });
  await expect(art).toContainText("Needs your answer: Two CallSling companies with this name");
  await expect(art).toContainText("CallSling · Art Electric & HVAC");
  await expect(art).toContainText("CallSling · Art HVAC");
  await expect(art.locator("td").last()).toHaveText("2");
  await expect(rows.filter({ hasText: "Flying Cow Roofing" })).toContainText(
    "CallSling · WB Roofing",
  );
  await expect(rows.filter({ hasText: "SVI Insurance Group" })).toContainText("None connected");
  await expect(rows.filter({ hasText: "SVI Insurance Group" }).locator("td").last()).toHaveText(
    "0",
  );
  await expect(switcher(page)).toContainText("Agency");
  await shot(page, "1-agency-clients");
});

test("the old messages address lands on the agency Clients list", async ({ page }) => {
  await signedInWith(page, [realDelivery]);
  await page.goto("/dashboard");

  await expect(page).toHaveURL(/\/clients$/);
  await expect(page.locator("h1")).toHaveText("Clients");
});

// #174: a combobox listing Agency, then every Client with a connection alphabetically; one with
// none (SVI and the Facade email Clients here) is left out.
test("the switcher lists Agency, then every connected Client alphabetically, and opens a Client's view", async ({
  page,
}) => {
  await signedInWith(page, mixed);
  await page.goto("/clients");
  await expect(page.locator("tbody tr")).toHaveCount(15);

  await switcher(page).click();
  await expect(switcherOptions(page)).toHaveText([
    /^Agency/,
    /Anderson Plumbing$/,
    /Art Electric & HVAC$/,
    /Drainiacz$/,
    /Flying Cow Roofing$/,
    /Johns Roofing$/,
    /Mobile Monkeys Garage$/,
    /North Dallas Roofing$/,
    /Nu Sunn$/,
    /RoyalBully Agency$/,
    /Trake Construction$/,
  ]);
  // No Inactive group while every Client is active (#109).
  await expect(page.getByText("Inactive", { exact: true })).toHaveCount(0);
  await shot(page, "2-switcher");

  // Typing a few letters narrows it.
  await page.getByPlaceholder("Type a Client's name…").fill("roof");
  await expect(switcherOptions(page)).toHaveText([
    /Flying Cow Roofing$/,
    /Johns Roofing$/,
    /North Dallas Roofing$/,
  ]);
  await screenshots(174)(page, "1-switcher-typed");
  await switcherOption(page, /Flying Cow Roofing/).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${CLIENT_IDS.flyingCow}$`));
  await expect(page.locator("h1")).toHaveText("Flying Cow Roofing");
  await expect(switcher(page)).toContainText("Flying Cow Roofing");
  // Only its own Messages: not other Clients', the unlinked company's or the unread delivery.
  const rows = leadRows(page);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("(555) 010-0201");
  await expect(rows.first()).toContainText("3:04");
  await shot(page, "3-client-view");

  await switcher(page).click();
  await switcherOption(page, /^Agency/).click();
  await expect(page).toHaveURL(/\/clients$/);
  await page.goBack();
  await expect(page.locator("h1")).toHaveText("Flying Cow Roofing");
});

// #174 stories 10–12, over #109's flag: a connected Client marked inactive goes in the Inactive
// group at the bottom, still filtered by typing and still opens its view. One with no connection
// (SVI) stays out, inactive or not.
test("the switcher lists connected inactive Clients in their own group at the bottom", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 }); // the whole Inactive group in the shot
  const inactive = new Set<string>([CLIENT_IDS.johns, CLIENT_IDS.drainiacz, CLIENT_IDS.svi]);
  await signedInWith(page, mixed, {
    clients: seededClients().map((c) => (inactive.has(c.id) ? { ...c, active: false } : c)),
  });
  await page.goto("/clients");

  await switcher(page).click();
  const inactiveGroup = page.getByRole("dialog").getByRole("group", { name: "Inactive" });
  await expect(inactiveGroup.getByRole("option")).toHaveText([/Drainiacz$/, /Johns Roofing$/]);
  await expect(switcherOptions(page).last()).toHaveText(/Johns Roofing$/);
  await expect(switcherOption(page, /SVI/)).toHaveCount(0);
  await screenshots(174)(page, "5-switcher-inactive");

  await page.getByPlaceholder("Type a Client's name…").fill("roof");
  await expect(switcherOptions(page)).toHaveText([
    /Flying Cow Roofing$/,
    /North Dallas Roofing$/,
    /Johns Roofing$/,
  ]);
  await switcherOption(page, /Johns Roofing/).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${CLIENT_IDS.johns}$`));
  await expect(page.locator("h1")).toHaveText("Johns Roofing");
});

test("a Client's view shows the real call once, with everything CallSling sent", async ({
  page,
}) => {
  // CallSling sending the same call twice still shows it once.
  await signedInWith(page, [realDelivery, { ...realDelivery, id: "again" }, ...mixed.slice(1)]);
  await page.goto(`/clients/${CLIENT_IDS.royalBully}`);

  await expect(page.locator("h1")).toHaveText("RoyalBully Agency");
  const rows = leadRows(page);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("(555) 010-0148");
  // Its Source is the tracking number until that number is labelled.
  await expect(rows.first()).toContainText("+19728469992");
  await expect(rows.first()).toContainText("11:31 AM");

  await rows.first().click();
  const call = leadPanel(page).getByRole("listitem");
  await expect(call).toHaveCount(1);
  await expect(call).toContainText("Outbound");
  await expect(call).toContainText("Oct 17, 11:31 AM");
  await call.getByText("Everything CallSling sent").click();
  await expect(call).toContainText("call.tracking_number_id");
  // The second copy isn't a second call, but it isn't hidden either.
  await expect(call.getByText(/^CallSling's webhook · received/)).toHaveCount(1);
  await expect(call.getByRole("link", { name: /Open recording/ })).toHaveAttribute(
    "href",
    "https://callsling.com/recording-43335931",
  );
  await shot(page, "4-client-view-details");
});

test("Art Electric & HVAC's two companies show as one Client, with its flag", async ({ page }) => {
  await signedInWith(page, mixed);
  await page.goto(`/clients/${CLIENT_IDS.art}`);

  await expect(page.locator("h1")).toHaveText("Art Electric & HVAC");
  await expect(page.locator("header").first()).toContainText(
    "Needs your answer: Two CallSling companies with this name ring different phones. One Client or two?",
  );
  // Both companies' calls, and the company named once.
  await expect(page.locator("header").first()).toContainText("CallSling: Art Electric & HVAC");
  await expect(leadRows(page)).toHaveCount(2);
  await shot(page, "5-art-flag");
});

test("a Client with nothing connected says so", async ({ page }) => {
  await signedInWith(page, mixed);
  await page.goto(`/clients/${CLIENT_IDS.svi}`);

  await expect(page.locator("h1")).toHaveText("SVI Insurance Group");
  await expect(page.getByText("Nothing is connected to this Client yet.")).toBeVisible();
});

test("on a phone, the switcher still opens a Client's view", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedInWith(page, mixed);
  await page.goto("/clients");
  await expect(page.locator("tbody tr")).toHaveCount(15);
  await shot(page, "6-phone-agency");

  await switcher(page).click();
  await switcherOption(page, /Flying Cow Roofing/).click();
  await expect(page.locator("h1")).toHaveText("Flying Cow Roofing");
  await expect(leadRows(page)).toHaveCount(1);
  await shot(page, "7-phone-client-view");
});

test("more than one page of deliveries all show", async ({ page }) => {
  const many = Array.from({ length: 1001 }, (_, i) =>
    fakeDelivery(
      `d${i}`,
      madeUpCall(i + 10, ["RoyalBully Agency", 36147], ["RoyalBully Agency", 13074392]),
      new Date(Date.UTC(2026, 9, 17) - i * 60_000).toISOString(),
    ),
  );
  await signedInWith(page, many);
  await page.goto(`/clients/${CLIENT_IDS.royalBully}/callsling`);

  await expect(page.getByText("1001 calls came in through CallSling's webhook.")).toBeVisible();
});
