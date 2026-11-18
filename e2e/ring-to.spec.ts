// #113: where each Facade phone rings, typed on its Client's config page, checked against the
// Client's Own phone by digits only, and kept in History with who and when. The fake backend logs
// each write as the database's trigger does (supabase/migrations/*_facade_phone_ring_to.sql). Made-up
// numbers. Screenshots go to .scratch/leads-dashboard/screens/113/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import {
  CLIENT_IDS,
  fakeApiRow,
  signedInWith,
  type FakeApiRow,
  type FakeContact,
  type FakeNumber,
} from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(113);

// The fake backend stamps each change at noon Central on 4 Nov (E2E_CHANGED_AT).
test.use({ timezoneId: "America/Chicago" });

// Flying Cow's two numbers, as CallSling's `tracking-numbers` lists them.
function trackingNumber(id: number, status: "Active" | "Inactive"): FakeApiRow {
  return fakeApiRow(`tn-${id}`, "tracking_number", String(id), {
    campaign_id: "13082531",
    company_id: "43373",
    tracking_number_id: id,
    tracking_phone_number: `+155501009${id % 100}`,
    number_status: status,
  });
}
const apiRows = [trackingNumber(70011, "Active"), trackingNumber(70012, "Inactive")];
// Their rows in the numbers table, as the database's triggers record them from those reads. A
// ring-to number is kept only for a number the table has, at the Client its company is linked to.
const numberRow = (id: number, companyId = "43373"): FakeNumber => ({
  tracking_number_id: String(id),
  phone_number: `+155501009${id % 100}`,
  company_id: companyId,
});
const callslingNumbers = [numberRow(70011), numberRow(70012)];

const OWN_PHONE: FakeContact = {
  client_id: CLIENT_IDS.flyingCow,
  kind: "own_phone",
  value: "(214) 555-0100",
  forwards_to: [],
  status: "confirmed",
  origin: "app",
  origin_date: "2026-11-04",
};

const facadePhones = (page: Page) =>
  page.getByRole("region", { name: "Contacts" }).getByRole("group", { name: "Facade phone" });
const phone = (page: Page, number: string) =>
  facadePhones(page)
    .getByRole("listitem")
    .filter({ has: page.getByText(number, { exact: true }) });
const entries = (page: Page) => page.getByRole("region", { name: "History" }).getByRole("listitem");

test("typing a ring-to number saves, is checked against the Own phone, and shows in History with who and when", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], {
    callsling_api_rows: apiRows,
    callsling_numbers: callslingNumbers,
    client_contacts: [OWN_PHONE],
  });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const active = phone(page, "+15550100911");
  const inactive = phone(page, "+15550100912");
  await expect(active).toContainText("Rings: not set");
  await expect(inactive).toContainText("Rings: not set");
  await shot(page, "1-not-set", facadePhones(page));

  // Digits only: "2145550100" is the Own phone "(214) 555-0100".
  await active.getByRole("button", { name: "Set the ring-to number for +15550100911" }).click();
  await active.getByLabel("Ring-to number for +15550100911").fill("2145550100");
  await active.getByRole("button", { name: "Save" }).click();
  await expect(active).toContainText("Rings: 2145550100");
  await expect(active).toContainText("matches Own phone");

  await inactive.getByRole("button", { name: "Set the ring-to number for +15550100912" }).click();
  await inactive.getByLabel("Ring-to number for +15550100912").fill("(214) 555-0199");
  await inactive.getByRole("button", { name: "Save" }).click();
  await expect(inactive).toContainText("Rings: (214) 555-0199");
  await expect(inactive).toContainText("differs from Own phone");
  await shot(page, "2-checked", facadePhones(page));

  await expect(entries(page)).toHaveText([
    /Ring-to number changed from \+15550100912 → not set to \+15550100912 → \(214\) 555-0199.*stefan@example\.com.*4 Nov 2026, 12:00/,
    /Ring-to number changed from \+15550100911 → not set to \+15550100911 → 2145550100.*stefan@example\.com.*4 Nov 2026, 12:00/,
  ]);
  await shot(page, "3-history", page.getByRole("region", { name: "History" }));

  // Saved empty, it is cleared.
  await active.getByRole("button", { name: "Change the ring-to number for +15550100911" }).click();
  await active.getByLabel("Ring-to number for +15550100911").fill("");
  await active.getByRole("button", { name: "Save" }).click();
  await expect(active).toContainText("Rings: not set");
  await expect(entries(page).first()).toContainText(
    "Ring-to number changed from +15550100911 → 2145550100 to +15550100911 → not set",
  );

  await expect
    .poll(() => backend.writes.map((w) => [w.table, w.method, w.body]))
    .toEqual([
      ["facade_phone_ring_tos", "POST", { tracking_number_id: "70011", ring_to: "2145550100" }],
      ["facade_phone_ring_tos", "POST", { tracking_number_id: "70012", ring_to: "(214) 555-0199" }],
      ["facade_phone_ring_tos", "POST", { tracking_number_id: "70011", ring_to: null }],
    ]);
  // Still there after a reload: saved, not just shown.
  await page.reload();
  await expect(phone(page, "+15550100912")).toContainText("differs from Own phone");
  await expect(entries(page)).toHaveCount(3);
});

test("a ring-to number with no Own phone to match is marked, and one that isn't a phone number is refused", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], {
    callsling_api_rows: apiRows,
    callsling_numbers: callslingNumbers,
    facade_phone_ring_tos: [{ tracking_number_id: "70011", ring_to: "(214) 555-0100" }],
  });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  await expect(phone(page, "+15550100911")).toContainText("differs from Own phone");

  const inactive = phone(page, "+15550100912");
  await inactive.getByRole("button", { name: "Set the ring-to number for +15550100912" }).click();
  await inactive.getByLabel("Ring-to number for +15550100912").fill("555-0100");
  await inactive.getByRole("button", { name: "Save" }).click();
  await expect(inactive).toContainText("A phone number needs at least 10 digits.");
  await expect.poll(() => backend.writes).toEqual([]);
});

// Review 3 of #152, F4: a ring-to number typed while the number was Flying Cow's stays with the
// number when its company moves to Art. Art's page shows it, and clearing it there goes in Art's
// History, as the database's trigger logs it.
test("a ring-to number whose number moved to another Client is cleared in that Client's History", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], {
    callsling_api_rows: apiRows,
    // 70011 now belongs to Art's company in the numbers table, so it is Art's Facade phone.
    callsling_numbers: [numberRow(70011, "43545"), numberRow(70012)],
    facade_phone_ring_tos: [{ tracking_number_id: "70011", ring_to: "(214) 555-0100" }],
  });

  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  await expect(phone(page, "+15550100912")).toContainText("Rings: not set");
  await expect(phone(page, "+15550100911")).toHaveCount(0);

  await page.goto(`/clients/${CLIENT_IDS.art}/config`);
  const moved = phone(page, "+15550100911");
  await expect(moved).toContainText("Rings: (214) 555-0100");
  await moved.getByRole("button", { name: "Change the ring-to number for +15550100911" }).click();
  await moved.getByLabel("Ring-to number for +15550100911").fill("");
  await moved.getByRole("button", { name: "Save" }).click();
  await expect(moved).toContainText("Rings: not set");
  await expect(entries(page).first()).toContainText(
    "Ring-to number changed from +15550100911 → (214) 555-0100 to +15550100911 → not set",
  );
  await expect
    .poll(() =>
      backend.tables.config_changes
        .filter((e) => e.table_name === "facade_phone_ring_tos")
        .map((e) => e.client_id),
    )
    .toEqual([CLIENT_IDS.art]);
});

// Review 3 of #152, F3: a number the numbers table doesn't have yet (its trigger missed it) is
// listed, but has no ring-to until the database's hourly fill-in records it, so the page never
// takes one that Health and History couldn't place.
test("a Facade phone the numbers table doesn't have yet offers no ring-to number", async ({
  page,
}) => {
  await signedInWith(page, [], {
    callsling_api_rows: apiRows,
    callsling_numbers: [numberRow(70012)],
  });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  // Listed with where it is shown (#112), but without a ring-to.
  await expect(phone(page, "+15550100911")).toContainText("+15550100911active");
  await expect(phone(page, "+15550100911")).not.toContainText("Rings");
  await expect(phone(page, "+15550100912")).toContainText("Rings: not set");
});
