// #114: a Client's Facade emails, edited on its config page by Facade domain, with catch-all on
// each, today's forward and the Facade email checks beside each address, and where each is shown,
// flagged as a Facade phone is. Each change shows in History with who and when. The fake backend
// refuses and logs as the database does (supabase/migrations/*_facade_emails.sql). Made-up
// addresses. Screenshots go to .scratch/leads-dashboard/screens/114/.
import { expect, test, type Page } from "@playwright/test";
import {
  CLIENT_IDS,
  signedInWith,
  type FakeContact,
  type FakeDomain,
  type FakeTables,
} from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(114);

// The fake backend stamps each change at noon Central on 4 Nov (E2E_CHANGED_AT).
test.use({ timezoneId: "America/Chicago" });

function domain(id: string, clientId: string, name: string, role: FakeDomain["role"]): FakeDomain {
  return {
    id,
    client_id: clientId,
    name,
    role,
    owner: null,
    owner_company: null,
    dns_control: null,
    dns_company: null,
    mail_host: null,
    mail_company: null,
  };
}

const READ: FakeContact = {
  id: "c0000000-0000-4000-8000-000000000001",
  client_id: CLIENT_IDS.flyingCow,
  kind: "facade_email",
  value: "info@flyingcow.example",
  forwards_to: ["owner@flyingcow.example"],
  status: "confirmed",
  origin: "server read",
  origin_date: "2026-10-29",
};

const TABLES: Partial<FakeTables> = {
  client_contacts: [READ],
  client_domains: [
    domain(
      "d0000000-0000-4000-8000-000000000001",
      CLIENT_IDS.flyingCow,
      "flyingcow.example",
      "both",
    ),
    domain(
      "d0000000-0000-4000-8000-000000000002",
      CLIENT_IDS.flyingCow,
      "cowmail.example",
      "facade_domain",
    ),
    domain("d0000000-0000-4000-8000-000000000003", CLIENT_IDS.nuSunn, "nusunn.example", "both"),
  ],
};

const emails = (page: Page) =>
  page.getByRole("region", { name: "Contacts" }).getByRole("group", { name: "Facade email" });
const byDomain = (page: Page, name: string) =>
  emails(page).getByRole("group", { name: `Facade domain ${name}` });
const address = (page: Page, value: string) =>
  emails(page)
    .getByRole("listitem")
    .filter({ has: page.getByText(value, { exact: true }) });
const add = (page: Page) => emails(page).getByRole("form", { name: "Add a Facade email" });
const entries = (page: Page) => page.getByRole("region", { name: "History" }).getByRole("listitem");

test("Facade emails are grouped by Facade domain with catch-all on, today's forward and the checks beside each", async ({
  page,
}) => {
  await signedInWith(page, [], TABLES);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  await expect(byDomain(page, "flyingcow.example")).toContainText("catch-all on");
  await expect(byDomain(page, "cowmail.example")).toContainText("catch-all on");
  await expect(byDomain(page, "cowmail.example")).toContainText("None yet");
  const info = address(page, "info@flyingcow.example");
  await expect(info).toContainText("Forwards to owner@flyingcow.example on our server today");
  await expect(info).toContainText("Forwarding: not checked yet");
  await expect(info).toContainText("Verified: not checked yet");
  await shot(page, "1-by-domain", emails(page));
});

test("adding, changing and removing a Facade email saves and shows in History; one on another domain is refused", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], TABLES);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  await add(page).getByLabel("Facade email", { exact: true }).fill("info@nusunn.example");
  await add(page).getByRole("button", { name: "Add" }).click();
  await expect(add(page)).toContainText(
    "nusunn.example isn't one of Flying Cow Roofing's Facade domains.",
  );
  await shot(page, "2-refused", emails(page));

  await add(page).getByLabel("Facade email", { exact: true }).fill("sales@cowmail.example");
  await add(page).getByRole("button", { name: "Add" }).click();
  await expect(byDomain(page, "cowmail.example")).toContainText("sales@cowmail.example");
  await expect(address(page, "sales@cowmail.example")).toContainText("Forwards to none yet");

  await info(page).getByRole("button", { name: "Change info@flyingcow.example" }).click();
  await info(page)
    .getByLabel("Facade email info@flyingcow.example")
    .fill("office@flyingcow.example");
  await info(page).getByRole("button", { name: "Save" }).click();
  await expect(byDomain(page, "flyingcow.example")).toContainText("office@flyingcow.example");
  // Its forward is the server read's, kept as it was.
  await expect(address(page, "office@flyingcow.example")).toContainText(
    "Forwards to owner@flyingcow.example",
  );

  await address(page, "sales@cowmail.example")
    .getByRole("button", { name: "Remove sales@cowmail.example" })
    .click();
  await expect(byDomain(page, "cowmail.example")).toContainText("None yet");

  await expect(entries(page)).toHaveText([
    /Facade email removed: sales@cowmail\.example.*stefan@example\.com.*4 Nov 2026, 12:00/,
    /Facade email changed from info@flyingcow\.example to office@flyingcow\.example.*stefan@example\.com/,
    /Facade email added: sales@cowmail\.example.*stefan@example\.com/,
    /Read from our servers, 29 Oct/,
  ]);
  await shot(page, "3-history", page.getByRole("region", { name: "History" }));
  await expect
    .poll(() => backend.writes.map((w) => [w.table, w.method]))
    .toEqual([
      ["client_contacts", "POST"],
      ["client_contacts", "PATCH"],
      ["client_contacts", "DELETE"],
    ]);
});

const info = (page: Page) => address(page, "info@flyingcow.example");

test("a Facade email shown on another Client's site is flagged, as a Facade phone is", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], TABLES);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  const places = emails(page).getByRole("group", { name: "Where info@flyingcow.example is shown" });
  const form = places.getByRole("form", { name: "Add where info@flyingcow.example is shown" });

  await form.getByLabel("Shown on", { exact: true }).selectOption({ label: "Client site" });
  await form
    .getByLabel("Site", { exact: true })
    .selectOption({ label: "nusunn.example (Nu Sunn)" });
  await form.getByRole("button", { name: "Add" }).click();
  await expect(places).toContainText("⚑ On another Client's site: nusunn.example, Nu Sunn's");
  await expect(entries(page).first()).toContainText(
    "Where shown added: info@flyingcow.example (Client site nusunn.example)",
  );
  await shot(page, "4-flagged", places);
  await expect
    .poll(() => backend.writes.map((w) => [w.table, w.body]))
    .toEqual([
      ["where_shown", expect.objectContaining({ contact_id: READ.id, kind: "client_site" })],
    ]);
});

test("a Client with no Facade domain is told to add one first", async ({ page }) => {
  await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.trake}/config`);
  await expect(emails(page)).toContainText("No Facade domain yet");
  await expect(add(page)).toHaveCount(0);
});
