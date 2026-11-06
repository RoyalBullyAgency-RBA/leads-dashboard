// #53: a Client's contacts on its config page, as read from our servers (#122). Own email and Own
// phone are edited there (#108, e2e/config-history.spec.ts), and Facade emails by Facade domain
// (#114, e2e/facade-emails.spec.ts); Facade phones are CallSling's. The
// rows are made-up samples in the shape of the server read; the real ones live only in the
// database (#52, story 27). Screenshots go to .scratch/leads-dashboard/screens/122/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_IDS, signedInWith, type FakeContact, type FakeDomain } from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(122);

function contact(
  clientId: string,
  kind: FakeContact["kind"],
  value: string,
  more: Partial<FakeContact> = {},
): FakeContact {
  return {
    client_id: clientId,
    kind,
    value,
    forwards_to: [],
    status: "confirmed",
    origin: "server read",
    origin_date: "2026-10-29",
    ...more,
  };
}

const SAMPLE: FakeContact[] = [
  contact(CLIENT_IDS.flyingCow, "facade_email", "info@flyingcow.example", {
    forwards_to: ["owner@flyingcow.example", "copies@agency.example"],
  }),
  contact(CLIENT_IDS.flyingCow, "facade_email", "lsa@flyingcow.example", {
    forwards_to: ["owner@flyingcow.example"],
  }),
  contact(CLIENT_IDS.nuSunn, "facade_email", "info@nusunn.example"),
];

// The Facade domains the server read's addresses use, as the migration makes them (#114).
const facadeDomain = (id: string, clientId: string, name: string): FakeDomain => ({
  id,
  client_id: clientId,
  name,
  role: "facade_domain",
  owner: null,
  owner_company: null,
  dns_control: null,
  dns_company: null,
  mail_host: null,
  mail_company: null,
});
const READ = {
  client_contacts: SAMPLE,
  client_domains: [
    facadeDomain("d0000000-0000-4000-8000-000000000001", CLIENT_IDS.flyingCow, "flyingcow.example"),
    facadeDomain("d0000000-0000-4000-8000-000000000002", CLIENT_IDS.nuSunn, "nusunn.example"),
  ],
};

const field = (page: Page, label: string) =>
  page.getByRole("region", { name: "Contacts" }).getByRole("group", { name: label });

test("Flying Cow's config page shows its Facade emails with today's forwards, dated by the read", async ({
  page,
}) => {
  await signedInWith(page, [], READ);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const contacts = page.getByRole("region", { name: "Contacts" });
  await expect(contacts).toContainText("Read from our servers on 29 Oct");
  await expect(contacts).not.toContainText("Client Contacts");
  await expect(contacts.getByRole("link")).toHaveCount(0);

  const facade = field(page, "Facade email");
  await expect(facade).toContainText("ours");
  await expect(facade).toContainText("Server read, 29 Oct");
  await expect(facade).toContainText("info@flyingcow.example");
  await expect(facade).toContainText("Forwards to owner@flyingcow.example, copies@agency.example");
  await expect(facade).toContainText("lsa@flyingcow.example");

  // Own email and Own phone start empty (#122): where they come from is still to be decided.
  for (const label of ["Own email", "Own phone"]) {
    await expect(field(page, label)).toContainText("theirs");
    await expect(field(page, label)).toContainText("None yet");
    await expect(field(page, label)).not.toContainText("Server read");
  }
  await shot(page, "1-flying-cow-contacts", contacts);
});

test("a Client the read found nothing for says none yet for each field", async ({ page }) => {
  await signedInWith(page, [], READ);
  await page.goto(`/clients/${CLIENT_IDS.trake}/config`);

  await expect(page.getByRole("region", { name: "Contacts" })).toContainText(
    "Read from our servers on 29 Oct",
  );
  for (const label of ["Facade email", "Own email", "Facade phone", "Own phone"])
    await expect(field(page, label)).toContainText("None yet");
  await shot(page, "2-nothing-read", page.getByRole("region", { name: "Contacts" }));
});

test("before the server read, the page says nothing has been read yet", async ({ page }) => {
  await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const contacts = page.getByRole("region", { name: "Contacts" });
  await expect(contacts).toContainText("None yet");
  await expect(field(page, "Facade email")).toContainText("None yet");
});

test("nothing on the page can change a Facade phone, and browsing it writes nothing", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], READ);
  await page.goto("/clients");
  await page.getByRole("link", { name: "Config of Flying Cow Roofing" }).click();
  await expect(field(page, "Facade email")).toContainText("info@flyingcow.example");

  // Facade phones are CallSling's (#110).
  await expect(field(page, "Facade phone").getByRole("textbox")).toHaveCount(0);
  await expect(field(page, "Facade phone").getByRole("button")).toHaveCount(0);
  // Facade emails are edited by Facade domain since #114 (e2e/facade-emails.spec.ts).
  await expect(
    field(page, "Facade email").getByRole("form", { name: "Add a Facade email" }),
  ).toBeVisible();
  await expect(page.getByLabel("Name of Flying Cow Roofing")).toBeVisible();

  await page.goto(`/clients/${CLIENT_IDS.nuSunn}/config`);
  await expect(field(page, "Facade email")).toContainText("info@nusunn.example");
  // A Facade email that forwards nowhere says so (review of #53).
  await expect(field(page, "Facade email")).toContainText("Forwards to none yet");
  await page.goto(`/clients/${CLIENT_IDS.trake}/config`);
  await expect(field(page, "Own phone")).toContainText("None yet");
  await expect.poll(() => backend.writes).toEqual([]);
});

test("on a phone, the contacts still read", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedInWith(page, [], READ);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  const contacts = page.getByRole("region", { name: "Contacts" });
  await expect(field(page, "Facade email")).toContainText("info@flyingcow.example");
  await shot(page, "3-phone", contacts);
});
