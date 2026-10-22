// #53: a Client's contacts, read-only, on its config page. The rows are made-up samples in the
// shape of the copy from Client Contacts; the real ones live only in the database (#52, story 27).
// Screenshots go to .scratch/leads-dashboard/screens/53/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_IDS, signedInWith, type FakeContact } from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(53);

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
    client_contacts_version: 43,
    client_contacts_date: "2026-10-18",
    ...more,
  };
}

const SAMPLE: FakeContact[] = [
  contact(CLIENT_IDS.flyingCow, "facade_email", "info@flyingcow.example", {
    forwards_to: ["owner@flyingcow.example", "copies@agency.example"],
  }),
  contact(CLIENT_IDS.flyingCow, "own_email", "owner@flyingcow.example"),
  contact(CLIENT_IDS.flyingCow, "own_phone", "214-555-0100", { status: "unconfirmed" }),
  contact(CLIENT_IDS.nuSunn, "facade_email", "info@nusunn.example"),
];

const field = (page: Page, label: string) =>
  page.getByRole("region", { name: "Contacts" }).getByRole("group", { name: label });

test("Flying Cow's config page shows its contacts, tagged, with the copy's date", async ({
  page,
}) => {
  await signedInWith(page, [], { client_contacts: SAMPLE });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const contacts = page.getByRole("region", { name: "Contacts" });
  await expect(contacts).toContainText("Copied from Client Contacts v43, as of 18 Oct");

  const facade = field(page, "Facade email");
  await expect(facade).toContainText("ours");
  await expect(facade).toContainText("Client Contacts");
  await expect(facade).toContainText("info@flyingcow.example");
  await expect(facade).toContainText("Forwards to owner@flyingcow.example, copies@agency.example");

  const ownEmail = field(page, "Own email");
  await expect(ownEmail).toContainText("theirs");
  await expect(ownEmail).toContainText("Client Contacts");
  await expect(ownEmail).toContainText("owner@flyingcow.example");
  await expect(ownEmail).not.toContainText("unconfirmed");

  const ownPhone = field(page, "Own phone");
  await expect(ownPhone).toContainText("theirs");
  await expect(ownPhone).toContainText("214-555-0100");
  await expect(ownPhone).toContainText("unconfirmed");

  // Where to change them today: the Client Contacts page, not here.
  await expect(contacts.getByRole("link", { name: "the Client Contacts page" })).toHaveAttribute(
    "href",
    /^https:\/\/claude\.ai\/artifact\//,
  );
  await shot(page, "1-flying-cow-contacts", contacts);
});

test("a Client with nothing copied says none yet for each field", async ({ page }) => {
  await signedInWith(page, [], { client_contacts: SAMPLE });
  await page.goto(`/clients/${CLIENT_IDS.trake}/config`);

  await expect(page.getByRole("region", { name: "Contacts" })).toContainText(
    "Copied from Client Contacts v43, as of 18 Oct",
  );
  for (const label of ["Facade email", "Own email", "Facade phone", "Own phone"])
    await expect(field(page, label)).toContainText("None yet");
  await shot(page, "2-nothing-copied", page.getByRole("region", { name: "Contacts" }));
});

test("before any copy, the page says nothing has been copied yet", async ({ page }) => {
  await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const contacts = page.getByRole("region", { name: "Contacts" });
  await expect(contacts).toContainText("Nothing copied from Client Contacts yet");
  await expect(field(page, "Facade email")).toContainText("None yet");
});

test("nothing on the page can change a contact, and browsing it writes nothing", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], { client_contacts: SAMPLE });
  await page.goto("/clients");
  await page.getByRole("link", { name: "Config of Flying Cow Roofing" }).click();
  await expect(field(page, "Facade email")).toContainText("info@flyingcow.example");

  const contacts = page.getByRole("region", { name: "Contacts" });
  await expect(contacts.getByRole("textbox")).toHaveCount(0);
  await expect(contacts.getByRole("button")).toHaveCount(0);
  // The name's Save is the only one left on the page (renaming stays, #52 story 24).
  await expect(page.getByRole("button", { name: /Save/ })).toHaveCount(1);
  await expect(page.getByRole("textbox")).toHaveCount(1);
  await expect(page.getByLabel("Name of Flying Cow Roofing")).toBeVisible();

  await page.goto(`/clients/${CLIENT_IDS.nuSunn}/config`);
  await expect(field(page, "Facade email")).toContainText("info@nusunn.example");
  // A Facade email that forwards nowhere says so (review of #53).
  await expect(field(page, "Facade email")).toContainText("Forwards to none yet");
  await page.goto(`/clients/${CLIENT_IDS.trake}/config`);
  await expect(field(page, "Own phone")).toContainText("None yet");
  expect(backend.writes).toEqual([]);
});

test("on a phone, the contacts still read", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedInWith(page, [], { client_contacts: SAMPLE });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  const contacts = page.getByRole("region", { name: "Contacts" });
  await expect(field(page, "Facade email")).toContainText("info@flyingcow.example");
  await shot(page, "3-phone", contacts);
});
