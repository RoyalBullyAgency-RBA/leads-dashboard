// #55: a Client's Facade phones on its config page, the CallSling tracking numbers seen in
// deliveries for its linked companies. Made-up numbers. Screenshots go to
// .scratch/leads-dashboard/screens/55/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_IDS, fakeCall, fakeDelivery, signedInWith } from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(55);

const ART: [string, number] = ["Art Electric & HVAC", 43545];
const ART_HVAC: [string, number] = ["Art Electric & HVAC", 43605];
const FLYING_COW: [string, number] = ["Flying Cow Roofing", 43373];

function call(id: number, company: [string, number], trackingPhone: string) {
  return fakeDelivery(
    `d${id}`,
    fakeCall(id, company, [company[0], company[1] + 1000], {
      tracking_phone_number: trackingPhone,
      tracking_number_id: 70000 + Number(trackingPhone.slice(-3)),
    }),
    `2026-10-17T1${id}:00:00Z`,
  );
}

const DELIVERIES = [
  call(1, ART, "+15550100801"),
  call(2, ART_HVAC, "+15550100802"),
  // A second call to the same number lists it once.
  call(3, ART, "+15550100801"),
  call(4, FLYING_COW, "+15550100901"),
];

const facadePhone = (page: Page) =>
  page.getByRole("region", { name: "Contacts" }).getByRole("group", { name: "Facade phone" });

test("Art's config page lists both its companies' numbers, ours, from CallSling", async ({
  page,
}) => {
  await signedInWith(page, DELIVERIES);
  await page.goto(`/clients/${CLIENT_IDS.art}/config`);

  const phones = facadePhone(page);
  await expect(phones).toContainText("ours");
  await expect(phones).toContainText("CallSling");
  await expect(phones.getByRole("listitem")).toHaveCount(2);
  await expect(phones.getByRole("listitem").nth(0)).toContainText("+15550100801");
  await expect(phones.getByRole("listitem").nth(0)).toContainText(
    "Art Electric & HVAC (Company 43545)",
  );
  await expect(phones.getByRole("listitem").nth(1)).toContainText("+15550100802");
  await expect(phones.getByRole("listitem").nth(1)).toContainText("(Company 43605)");
  await expect(phones).not.toContainText("+15550100901");
  await expect(phones).toContainText("A number appears once a call to it has reached the app.");
  await shot(page, "1-art-two-companies", page.getByRole("region", { name: "Contacts" }));
});

test("Flying Cow's config page lists only its own company's number", async ({ page }) => {
  await signedInWith(page, DELIVERIES);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const phones = facadePhone(page);
  await expect(phones.getByRole("listitem")).toHaveCount(1);
  await expect(phones).toContainText("+15550100901");
});

test('a Client with no CallSling company says "No CallSling"', async ({ page }) => {
  await signedInWith(page, DELIVERIES);
  await page.goto(`/clients/${CLIENT_IDS.trinity}/config`);

  await expect(facadePhone(page)).toContainText("No CallSling");
  await shot(page, "2-no-callsling", page.getByRole("region", { name: "Contacts" }));
});

test("a linked company no call has reached the app from says none yet, and why", async ({
  page,
}) => {
  const backend = await signedInWith(page, DELIVERIES);
  await page.goto(`/clients/${CLIENT_IDS.nuSunn}/config`);

  const phones = facadePhone(page);
  await expect(phones).toContainText("None yet");
  await expect(phones).toContainText("A number appears once a call to it has reached the app.");
  await shot(page, "3-none-yet", page.getByRole("region", { name: "Contacts" }));
  expect(backend.writes).toEqual([]);
});
