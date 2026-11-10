// #191: a Client's Twilio subaccount, GHL location and Vapi assistant linked on its config page by
// ID, or marked None with a reason; each change in History, and an ID another Client has refused,
// naming that Client. The fake backend logs and refuses as the database does
// (supabase/migrations/*_client_platform_links.sql). The IDs are made up. Screenshots go to
// .scratch/leads-dashboard/screens/191/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_IDS, signedInWith } from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(191);

// The fake backend stamps each change at noon Central on 4 Nov (E2E_CHANGED_AT).
test.use({ timezoneId: "America/Chicago" });

const SID = `AC${"0123456789abcdef".repeat(2)}`;
const SID2 = `AC${"fedcba9876543210".repeat(2)}`;
const VAPI = "1a2b3c4d-1111-4111-8111-111111111111";

const links = (page: Page) => page.getByRole("region", { name: "Platform links" });
const line = (page: Page, label: string) =>
  links(page).getByRole("group", { name: label, exact: true });
const entries = (page: Page) => page.getByRole("region", { name: "History" }).getByRole("listitem");

async function linkId(page: Page, label: string, id: string) {
  const link = line(page, label);
  await link.getByRole("button", { name: new RegExp(`^(Link|Change) ${label}$`) }).click();
  await link.getByLabel(`${label} ID of Flying Cow Roofing`).fill(id);
  await link.getByRole("button", { name: "Save" }).click();
}

async function markNone(page: Page, label: string, reason: string) {
  const link = line(page, label);
  await link.getByRole("button", { name: `Mark ${label} None` }).click();
  await link.getByLabel(`Why Flying Cow Roofing has no ${label}`).fill(reason);
  await link.getByRole("button", { name: "Save" }).click();
}

test("each link saves, changes and clears, and each change shows in History with who and when", async ({
  page,
}) => {
  const backend = await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  for (const label of ["Twilio subaccount", "GHL location", "Vapi assistant"])
    await expect(line(page, label)).toContainText("None yet");
  // CallSling's company link stays where it was.
  await expect(page.getByRole("region", { name: "CallSling" })).toContainText("Flying Cow Roofing");
  await shot(page, "1-none-yet", links(page));

  // Pasted with spaces and in capitals, saved as Twilio writes it.
  await linkId(page, "Twilio subaccount", `  ${SID.toUpperCase()} `);
  await expect(line(page, "Twilio subaccount")).toContainText(SID);
  await markNone(page, "GHL location", "not in GHL");
  await expect(line(page, "GHL location")).toContainText("None: not in GHL");
  await linkId(page, "Vapi assistant", VAPI);
  await expect(line(page, "Vapi assistant")).toContainText(VAPI);
  await shot(page, "2-linked", links(page));

  // Changed, then cleared back to None yet.
  await linkId(page, "Twilio subaccount", SID2);
  await expect(line(page, "Twilio subaccount")).toContainText(SID2);
  await line(page, "Vapi assistant").getByRole("button", { name: "Clear Vapi assistant" }).click();
  await expect(line(page, "Vapi assistant")).toContainText("None yet");

  await expect(entries(page)).toHaveText([
    new RegExp(`Vapi assistant cleared, was ${VAPI}.*stefan@example\\.com.*4 Nov 2026, 12:00`),
    new RegExp(`Twilio subaccount changed from ${SID} to ${SID2}.*stefan@example\\.com`),
    new RegExp(`Vapi assistant set to ${VAPI}.*stefan@example\\.com`),
    /GHL location set to None \(not in GHL\).*stefan@example\.com/,
    new RegExp(`Twilio subaccount set to ${SID}.*stefan@example\\.com`),
  ]);
  await shot(page, "3-history", page.getByRole("region", { name: "History" }));

  await expect
    .poll(() => backend.writes.map((w) => [w.table, w.method, w.body]))
    .toEqual([
      [
        "client_platform_links",
        "POST",
        {
          client_id: CLIENT_IDS.flyingCow,
          platform: "twilio",
          external_id: SID,
          none_reason: null,
        },
      ],
      [
        "client_platform_links",
        "POST",
        {
          client_id: CLIENT_IDS.flyingCow,
          platform: "ghl",
          external_id: null,
          none_reason: "not in GHL",
        },
      ],
      [
        "client_platform_links",
        "POST",
        { client_id: CLIENT_IDS.flyingCow, platform: "vapi", external_id: VAPI, none_reason: null },
      ],
      ["client_platform_links", "PATCH", { external_id: SID2, none_reason: null }],
      ["client_platform_links", "DELETE", null],
    ]);

  // Saved, not just shown.
  await page.reload();
  await expect(line(page, "Twilio subaccount")).toContainText(SID2);
  await expect(line(page, "GHL location")).toContainText("None: not in GHL");
  await expect(line(page, "Vapi assistant")).toContainText("None yet");
});

test("an ID another Client already has is refused, naming that Client, and nothing is saved", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], {
    client_platform_links: [
      { client_id: CLIENT_IDS.nuSunn, platform: "twilio", external_id: SID, none_reason: null },
    ],
  });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  await linkId(page, "Twilio subaccount", SID);
  await expect(line(page, "Twilio subaccount").getByRole("alert")).toHaveText(
    `Twilio subaccount ${SID} is already linked to Nu Sunn.`,
  );
  await shot(page, "4-refused", links(page));
  await expect.poll(() => backend.writes).toEqual([]);

  // Linked to Nu Sunn elsewhere after this page read the links: the database refuses it, naming Nu
  // Sunn all the same.
  backend.tables.client_platform_links.push({
    client_id: CLIENT_IDS.nuSunn,
    platform: "ghl",
    external_id: "LocNuSunn1",
    none_reason: null,
  });
  await linkId(page, "GHL location", "LocNuSunn1");
  await expect(line(page, "GHL location").getByRole("alert")).toHaveText(
    "GHL location LocNuSunn1 is already linked to Nu Sunn.",
  );
  await expect(entries(page)).toHaveCount(0);
});

test("a pasted Auth token isn't taken as a Twilio subaccount SID", async ({ page }) => {
  const backend = await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  await linkId(page, "Twilio subaccount", "0123456789abcdef0123456789abcdef");
  await expect(line(page, "Twilio subaccount").getByRole("alert")).toHaveText(
    "A Twilio subaccount SID is AC followed by 32 letters and digits (0–9, a–f).",
  );
  // None needs a reason, so the next person knows nobody needs to look again.
  await line(page, "Twilio subaccount").getByRole("button", { name: "Cancel" }).click();
  await markNone(page, "Twilio subaccount", "   ");
  await expect(line(page, "Twilio subaccount").getByRole("alert")).toHaveText(
    "Say why Flying Cow Roofing has no Twilio subaccount.",
  );
  await expect.poll(() => backend.writes).toEqual([]);
});
