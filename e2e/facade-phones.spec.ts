// #110: a Client's Facade phones on its config page: every number CallSling's API lists for its
// CallSling companies, active or inactive, under campaign and company, plus any seen only in a
// delivery so far (#55). Made-up calls and numbers. Screenshots go to
// .scratch/leads-dashboard/screens/110/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import {
  CLIENT_IDS,
  FLYING_COW_CALLSLING,
  fakeApiRow,
  fakeCall,
  fakeDelivery,
  signedInWith,
  type FakeApiRow,
} from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(110);

// A tracking number as `tracking-numbers` lists it.
function trackingNumber(
  id: number,
  companyId: string,
  campaignId: string,
  status: "Active" | "Inactive",
): FakeApiRow {
  return fakeApiRow(`tn-${id}`, "tracking_number", String(id), {
    campaign_id: campaignId,
    company_id: companyId,
    tracking_number_id: id,
    tracking_phone_number: `+155501009${id % 100}`,
    number_status: status,
  });
}

function campaign(id: string, companyId: string, name: string): FakeApiRow {
  return fakeApiRow(`camp-${id}`, "campaign", id, {
    campaign_id: id,
    company_id: companyId,
    campaign_name: name,
    status: "active",
    time_zone: "US/Central",
  });
}

// Flying Cow's company and campaign IDs, as `tracking-numbers` and `all-campaigns` give them.
const [[, cowCompanyId], [WB_CAMPAIGN, wbCampaignId]] = FLYING_COW_CALLSLING;
const COW_COMPANY_ID = String(cowCompanyId);
const WB_CAMPAIGN_ID = String(wbCampaignId);

// Flying Cow: one active number with calls, one inactive nobody has called. Art: a number on each
// of its two campaigns. Nu Sunn: one of its own.
const apiRows = [
  trackingNumber(70011, COW_COMPANY_ID, WB_CAMPAIGN_ID, "Active"),
  trackingNumber(70012, COW_COMPANY_ID, WB_CAMPAIGN_ID, "Inactive"),
  trackingNumber(70021, "43545", "13082737", "Active"),
  trackingNumber(70022, "43605", "13082801", "Inactive"),
  trackingNumber(70031, "43220", "13082339", "Active"),
  campaign(WB_CAMPAIGN_ID, COW_COMPANY_ID, WB_CAMPAIGN),
  campaign("13082737", "43545", "Art Electric & HVAC"),
  campaign("13082801", "43605", "Art HVAC"),
  campaign("13082339", "43220", "Nu Sunn"),
];

// Calls to Flying Cow's active number, and one to a number CallSling's list doesn't have yet.
const deliveries = [
  fakeDelivery(
    "cow-1",
    fakeCall(1, ...FLYING_COW_CALLSLING, {
      tracking_number_id: 70011,
      tracking_phone_number: "+15550100911",
    }),
    "2026-10-17T15:31:20Z",
  ),
  fakeDelivery(
    "cow-new",
    fakeCall(2, ...FLYING_COW_CALLSLING, {
      tracking_number_id: 70019,
      tracking_phone_number: "+15550100919",
    }),
    "2026-10-17T14:31:20Z",
  ),
];

const facadePhone = (page: Page) =>
  page.getByRole("region", { name: "Contacts" }).getByRole("group", { name: "Facade phone" });

test("Flying Cow's Facade phones are CallSling's numbers, active and inactive, with campaign, company and status", async ({
  page,
}) => {
  await signedInWith(page, deliveries, { callsling_api_rows: apiRows });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const phones = facadePhone(page);
  await expect(phones).toContainText("ours");
  await expect(phones).toContainText("CallSling");
  await expect(phones).toContainText("Campaign WB Roofing · Company Flying Cow Roofing");
  // Each with where it rings, typed on this page (#113); none is set yet.
  await expect(phones.getByRole("listitem")).toHaveText([
    "+15550100911activeRings: not setSet",
    // Inactive, and never called.
    "+15550100912inactiveRings: not setSet",
    // Called, but not in CallSling's list yet.
    "+15550100919not in CallSling's list yetRings: not setSet",
  ]);
  // Nobody else's numbers.
  await expect(phones).not.toContainText("+15550100921");
  await expect(page.getByRole("region", { name: "Contacts" })).toContainText(
    "Facade phones mirror CallSling, active or inactive",
  );
  await shot(page, "1-flying-cow", page.getByRole("region", { name: "Contacts" }));
});

test("Art Electric & HVAC lists a number under each of its two campaigns", async ({ page }) => {
  await signedInWith(page, [], { callsling_api_rows: apiRows });
  await page.goto(`/clients/${CLIENT_IDS.art}/config`);

  const phones = facadePhone(page);
  await expect(phones).toContainText("Campaign Art Electric & HVAC · Company Art Electric & HVAC");
  await expect(phones).toContainText("Campaign Art HVAC · Company Art Electric & HVAC");
  await expect(phones.getByRole("listitem")).toHaveText([
    /^\+15550100921active/,
    /^\+15550100922inactive/,
  ]);
  await shot(page, "2-art-two-campaigns", page.getByRole("region", { name: "Contacts" }));
});

test('a Client with no CallSling company says "No CallSling"', async ({ page }) => {
  await signedInWith(page, deliveries, { callsling_api_rows: apiRows });
  await page.goto(`/clients/${CLIENT_IDS.trinity}/config`);

  await expect(facadePhone(page)).toContainText("No CallSling");
  await expect(facadePhone(page).getByRole("listitem")).toHaveCount(0);
});

test('a Client CallSling lists no number for says "None yet", and when one appears', async ({
  page,
}) => {
  const backend = await signedInWith(page, deliveries, { callsling_api_rows: apiRows });
  await page.goto(`/clients/${CLIENT_IDS.trake}/config`);

  await expect(facadePhone(page)).toContainText("None yet");
  await expect(facadePhone(page)).toContainText(
    "A number appears here once CallSling's daily list has it, or a call to it reaches the app.",
  );
  // Showing them reads only what the app already has, and writes nothing.
  await expect.poll(() => backend.writes).toEqual([]);
});
