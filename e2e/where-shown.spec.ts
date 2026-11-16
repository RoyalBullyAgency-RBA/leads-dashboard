// #112: where a Facade phone is shown, set on its Client's config page: each place, the number's
// Source, and the two flags, which warn and never stop a save; each change in History with who and
// when, and the Client's view filtering by the new Source. The fake backend logs each write as the
// database's trigger does (supabase/migrations/*_where_shown.sql). Made-up numbers and names.
// Screenshots go to .scratch/leads-dashboard/screens/112/.
import { expect, test, type Page } from "@playwright/test";
import {
  CLIENT_IDS,
  fakeCall,
  fakeDelivery,
  signedInWith,
  type FakeDomain,
  type FakeTables,
} from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(112);

// The fake backend stamps each change at noon Central on 4 Nov (E2E_CHANGED_AT).
test.use({ timezoneId: "America/Chicago" });

const PHONE = "+15550100811";

// Two calls to one of Flying Cow's numbers (WB Roofing, company 43373).
const deliveries = [1, 2].map((id) =>
  fakeDelivery(
    `cow-${id}`,
    fakeCall(id, ["Flying Cow Roofing", 43373], ["WB Roofing", 13082531], {
      tracking_phone_number: PHONE,
      tracking_number_id: 70011,
    }),
    `2026-10-17T1${id}:31:20Z`,
  ),
);

function site(id: string, clientId: string, name: string): FakeDomain {
  return {
    id,
    client_id: clientId,
    name,
    role: "client_site",
    owner: null,
    owner_company: null,
    dns_control: null,
    dns_company: null,
    mail_host: null,
    mail_company: null,
  };
}

const TABLES: Partial<FakeTables> = {
  callsling_numbers: [{ tracking_number_id: "70011", phone_number: PHONE, company_id: "43373" }],
  client_domains: [
    site("d0000000-0000-4000-8000-000000000001", CLIENT_IDS.flyingCow, "flyingcow.example"),
    site("d0000000-0000-4000-8000-000000000002", CLIENT_IDS.nuSunn, "nusunn.example"),
  ],
};

const places = (page: Page) =>
  page.getByRole("region", { name: "Contacts" }).getByRole("group", {
    name: `Where ${PHONE} is shown`,
  });
const addForm = (page: Page) =>
  places(page).getByRole("form", { name: `Add where ${PHONE} is shown` });
const entries = (page: Page) => page.getByRole("region", { name: "History" }).getByRole("listitem");

test("a number shown in two places, one on another Client's site, saves and shows its flags; each change shows in History", async ({
  page,
}) => {
  const backend = await signedInWith(page, deliveries, TABLES);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  await expect(places(page)).toContainText(`Source: ${PHONE}`);
  await expect(places(page)).toContainText("Shown nowhere yet");

  await addForm(page)
    .getByLabel("Shown on", { exact: true })
    .selectOption({ label: "Google Business Profile" });
  await addForm(page).getByRole("button", { name: "Add" }).click();
  await expect(places(page)).toContainText("Source: Google Business Profile");
  await expect(places(page)).not.toContainText("⚑");

  await addForm(page)
    .getByLabel("Shown on", { exact: true })
    .selectOption({ label: "Client site" });
  await expect(addForm(page).getByLabel("Site", { exact: true })).toHaveValue(
    "d0000000-0000-4000-8000-000000000001",
  );
  await addForm(page)
    .getByLabel("Site", { exact: true })
    .selectOption({ label: "nusunn.example (Nu Sunn)" });
  await addForm(page).getByRole("button", { name: "Add" }).click();

  await expect(places(page)).toContainText("Source: Client site or Google Business Profile");
  await expect(places(page)).toContainText("⚑ Shown in two places");
  await expect(places(page)).toContainText("⚑ On another Client's site: nusunn.example, Nu Sunn's");
  await expect(places(page).getByRole("listitem")).toHaveText([
    /Client site nusunn\.example/,
    /Google Business Profile/,
  ]);
  await shot(page, "1-flagged", places(page));

  await expect(entries(page)).toHaveText([
    /Where shown added: \+15550100811 \(Client site nusunn\.example\).*stefan@example\.com.*4 Nov 2026, 12:00/,
    /Where shown added: \+15550100811 \(Google Business Profile\).*stefan@example\.com.*4 Nov 2026, 12:00/,
  ]);
  await shot(page, "2-history", page.getByRole("region", { name: "History" }));
  await expect
    .poll(() => backend.writes.map((w) => [w.table, w.method]))
    .toEqual([
      ["where_shown", "POST"],
      ["where_shown", "POST"],
    ]);

  // The Client's view filters by the number's one Source, naming both places.
  await page.getByRole("link", { name: "See its Messages" }).click();
  await expect(
    page.getByRole("group", { name: "Sources" }).getByRole("button", {
      name: /Client site or Google Business Profile/,
    }),
  ).toContainText("2 people");
  await shot(page, "3-client-view-source");
});

test("removing a place shows in History, and its flag goes", async ({ page }) => {
  await signedInWith(page, deliveries, {
    ...TABLES,
    where_shown: [
      {
        id: "e1",
        tracking_number_id: "70011",
        kind: "google_business_profile",
        domain_id: null,
        note: null,
      },
      { id: "e2", tracking_number_id: "70011", kind: "other", domain_id: null, note: "Van wrap" },
    ],
  });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  await expect(places(page)).toContainText("⚑ Shown in two places");
  await expect(places(page)).toContainText("Source: Google Business Profile or Van wrap");

  await places(page)
    .getByRole("button", { name: `Remove Van wrap from ${PHONE}` })
    .click();
  await expect(places(page)).toContainText("Source: Google Business Profile");
  await expect(places(page)).not.toContainText("⚑");
  await expect(entries(page)).toHaveText([
    /Where shown removed: \+15550100811 \(Somewhere else: Van wrap\).*stefan@example\.com/,
  ]);
});

test("somewhere else must be named before it saves", async ({ page }) => {
  const backend = await signedInWith(page, deliveries, TABLES);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  await addForm(page)
    .getByLabel("Shown on", { exact: true })
    .selectOption({ label: "Somewhere else" });
  await addForm(page).getByRole("button", { name: "Add" }).click();
  await expect(addForm(page)).toContainText("Name where it is shown.");

  await addForm(page).getByLabel("Where", { exact: true }).fill("Van wrap");
  await addForm(page).getByRole("button", { name: "Add" }).click();
  await expect(places(page)).toContainText("Source: Van wrap");
  await expect
    .poll(() => backend.writes.map((w) => [w.table, w.method, w.body]))
    .toEqual([
      ["where_shown", "POST", expect.objectContaining({ kind: "other", note: "Van wrap" })],
    ]);
});

// The numbers table's triggers are best effort (#157): a number the config page lists from its
// calls may be missing from it, or held there without a company. Its place still saves, and is in
// its Client's History, since the database records the number from those calls first.
for (const [what, numbers] of [
  ["missing from the numbers table", []],
  [
    "held without a company",
    [{ tracking_number_id: "70011", phone_number: PHONE, company_id: null }],
  ],
] as const)
  test(`a number ${what} saves where it is shown, in History`, async ({ page }) => {
    await signedInWith(page, deliveries, { ...TABLES, callsling_numbers: [...numbers] });
    await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
    await addForm(page).getByLabel("Shown on", { exact: true }).selectOption({ label: "Ad" });
    await addForm(page).getByRole("button", { name: "Add" }).click();
    await expect(places(page)).toContainText("Source: Ad");
    await expect(entries(page)).toHaveText([
      /Where shown added: \+15550100811 \(Ad\).*stefan@example\.com/,
    ]);
  });
