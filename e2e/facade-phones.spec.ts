// #55: a Client's Facade phones on its config page, the tracking numbers seen in deliveries for its
// CallSling companies. Made-up calls and numbers. Screenshots go to
// .scratch/leads-dashboard/screens/55/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_IDS, fakeCall, fakeDelivery, signedInWith } from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(55);

// Flying Cow's company twice on one number and once on another, Art's two companies once each,
// and Nu Sunn's company once.
const deliveries = [
  fakeDelivery(
    "cow-1",
    fakeCall(1, ["Flying Cow Roofing", 43373], ["WB Roofing", 13082531]),
    "2026-10-17T15:31:20Z",
  ),
  fakeDelivery(
    "cow-2",
    fakeCall(2, ["Flying Cow Roofing", 43373], ["WB Roofing", 13082531], {
      tracking_number_id: 70001,
      tracking_phone_number: "+15550100801",
    }),
    "2026-10-17T14:31:20Z",
  ),
  fakeDelivery(
    "cow-3",
    fakeCall(3, ["Flying Cow Roofing", 43373], ["WB Roofing", 13082531]),
    "2026-10-17T13:31:20Z",
  ),
  fakeDelivery(
    "art-electric",
    fakeCall(4, ["Art Electric & HVAC", 43545], ["Art Electric & HVAC", 13082737]),
    "2026-10-17T12:31:20Z",
  ),
  fakeDelivery(
    "art-hvac",
    fakeCall(5, ["Art Electric & HVAC", 43605], ["Art HVAC", 13082801]),
    "2026-10-17T11:31:20Z",
  ),
  fakeDelivery(
    "nu-sunn",
    fakeCall(6, ["Nu Sunn", 43220], ["Nu Sunn", 13082339]),
    "2026-10-17T10:31:20Z",
  ),
];

const facadePhone = (page: Page) =>
  page.getByRole("region", { name: "Contacts" }).getByRole("group", { name: "Facade phone" });

test("Flying Cow's Facade phones are the numbers its calls came in on, ours, from CallSling", async ({
  page,
}) => {
  await signedInWith(page, deliveries);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const phones = facadePhone(page);
  await expect(phones).toContainText("ours");
  await expect(phones).toContainText("CallSling");
  await expect(phones.getByRole("listitem")).toHaveText(["+15550100801", "+15550100803"]);
  // Nobody else's numbers.
  await expect(phones).not.toContainText("+15550100804");
  await expect(phones).toContainText(
    "A number appears here once a call to it has reached the app.",
  );
  // Where to change them today: CallSling, not here.
  await expect(page.getByRole("region", { name: "Contacts" })).toContainText(
    "Facade phones mirror CallSling",
  );
  await shot(page, "1-flying-cow", page.getByRole("region", { name: "Contacts" }));
});

test("Art Electric & HVAC lists both its companies' numbers", async ({ page }) => {
  await signedInWith(page, deliveries);
  await page.goto(`/clients/${CLIENT_IDS.art}/config`);

  await expect(facadePhone(page).getByRole("listitem")).toHaveText([
    "+15550100804",
    "+15550100805",
  ]);
  await shot(page, "2-art-two-companies", page.getByRole("region", { name: "Contacts" }));
});

test('a Client with no CallSling company says "No CallSling"', async ({ page }) => {
  await signedInWith(page, deliveries);
  await page.goto(`/clients/${CLIENT_IDS.trinity}/config`);

  await expect(facadePhone(page)).toContainText("No CallSling");
  await expect(facadePhone(page).getByRole("listitem")).toHaveCount(0);
  await shot(page, "3-no-callsling", page.getByRole("region", { name: "Contacts" }));
});

test('a Client whose company no call has reached yet says "None yet", and why', async ({
  page,
}) => {
  const backend = await signedInWith(page, deliveries);
  await page.goto(`/clients/${CLIENT_IDS.trake}/config`);

  await expect(facadePhone(page)).toContainText("None yet");
  await expect(facadePhone(page)).toContainText(
    "A number appears here once a call to it has reached the app.",
  );
  // Showing them reads only what the app already has, and writes nothing.
  expect(backend.writes).toEqual([]);
});
