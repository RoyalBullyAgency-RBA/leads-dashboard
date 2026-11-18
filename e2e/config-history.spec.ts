// #108: a Client's Own email and Own phone edited on its config page, and the History each change
// shows in, with who and when. The fake backend logs each write as the database's trigger does
// (supabase/migrations/*_config_history.sql). The values are made up: real ones live only in the
// database (#52, story 27). Screenshots go to .scratch/leads-dashboard/screens/108/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_IDS, signedInWith, type FakeContact } from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(108);

// The fake backend stamps each change at noon Central on 4 Nov (E2E_CHANGED_AT).
test.use({ timezoneId: "America/Chicago" });

function serverRead(clientId: string, value: string): FakeContact {
  return {
    client_id: clientId,
    kind: "facade_email",
    value,
    forwards_to: ["owner@cow.example"],
    status: "confirmed",
    origin: "server read",
    origin_date: "2026-10-29",
  };
}

const SAMPLE: FakeContact[] = [
  serverRead(CLIENT_IDS.flyingCow, "info@flyingcow.example"),
  serverRead(CLIENT_IDS.flyingCow, "lsa@flyingcow.example"),
  serverRead(CLIENT_IDS.nuSunn, "info@nusunn.example"),
];

const field = (page: Page, label: string) =>
  page.getByRole("region", { name: "Contacts" }).getByRole("group", { name: label });
const history = (page: Page) => page.getByRole("region", { name: "History" });
const entries = (page: Page) => history(page).getByRole("listitem");

test("changing an Own email and an Own phone saves, and each change shows in History with who and when", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], { client_contacts: SAMPLE });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const email = field(page, "Own email");
  const phone = field(page, "Own phone");
  await expect(email).toContainText("None yet");
  await expect(phone).toContainText("None yet");
  await expect(page.getByRole("region", { name: "Contacts" })).toContainText(
    "Own email and Own phone are edited here",
  );
  await expect(entries(page)).toHaveCount(1);
  await shot(page, "1-none-yet", email);

  await email.getByLabel("Add an Own email").fill("owner@flyingcow.example");
  await email.getByRole("button", { name: "Add" }).click();
  await expect(email).toContainText("owner@flyingcow.example");
  await expect(email).not.toContainText("None yet");

  await phone.getByLabel("Add an Own phone").fill("(214) 555-0100");
  await phone.getByRole("button", { name: "Add" }).click();
  await expect(phone).toContainText("(214) 555-0100");

  await email.getByRole("button", { name: "Change owner@flyingcow.example" }).click();
  await email.getByLabel("Own email owner@flyingcow.example").fill("boss@flyingcow.example");
  await email.getByRole("button", { name: "Save" }).click();
  await expect(email).toContainText("boss@flyingcow.example");
  await expect(email).not.toContainText("owner@flyingcow.example");

  await expect(entries(page)).toHaveText([
    /Own email changed from owner@flyingcow\.example to boss@flyingcow\.example.*stefan@example\.com.*4 Nov 2026, 12:00/,
    /Own phone added: \(214\) 555-0100.*stefan@example\.com.*4 Nov 2026, 12:00/,
    // The first Own email also makes the Client its own recipient (#116).
    /Recipient added: the Client · email owner@flyingcow\.example · form · on.*stefan@example\.com/,
    /Own email added: owner@flyingcow\.example.*stefan@example\.com.*4 Nov 2026, 12:00/,
    /Read from our servers, 29 Oct/,
  ]);
  await shot(page, "2-edited", page.getByRole("region", { name: "Contacts" }));
  await shot(page, "3-history", history(page));

  await phone.getByRole("button", { name: "Remove (214) 555-0100" }).click();
  await expect(phone).toContainText("None yet");
  await expect(entries(page).first()).toContainText("Own phone removed: (214) 555-0100");

  // The removal's History entry is read back after its write answered.
  await expect
    .poll(() => backend.writes.map((w) => [w.table, w.method]))
    .toEqual([
      ["client_contacts", "POST"],
      ["client_contacts", "POST"],
      ["client_contacts", "PATCH"],
      ["client_contacts", "DELETE"],
    ]);
  // The edits are still there after a reload: they were saved, not just shown.
  await page.reload();
  await expect(field(page, "Own email")).toContainText("boss@flyingcow.example");
  // Five changes and the read, the Client as its own recipient among them (#116).
  await expect(entries(page)).toHaveCount(6);
});

test("an Own email or Own phone that can't be right is refused before it is saved", async ({
  page,
}) => {
  const backend = await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.trake}/config`);

  const email = field(page, "Own email");
  await email.getByLabel("Add an Own email").fill("owner.trake.example");
  await email.getByRole("button", { name: "Add" }).click();
  await expect(email).toContainText("That isn't an email address.");

  const phone = field(page, "Own phone");
  await phone.getByLabel("Add an Own phone").fill("555-0100");
  await phone.getByRole("button", { name: "Add" }).click();
  await expect(phone).toContainText("A phone number needs at least 10 digits.");
  await shot(page, "4-refused", page.getByRole("region", { name: "Contacts" }));

  // A good one after them is saved and shows once its write has answered, so a write sent by
  // either refused one would have arrived first. Only the good one reached the backend.
  await email.getByLabel("Add an Own email").fill("owner@trake.example");
  await email.getByRole("button", { name: "Add" }).click();
  await expect(email).toContainText("owner@trake.example");
  await expect
    .poll(() => backend.writes.map((w) => [w.table, w.method, w.body]))
    .toEqual([
      ["client_contacts", "POST", expect.objectContaining({ value: "owner@trake.example" })],
    ]);
});

// The fake backend refuses what the database's grants refuse, so a test can't pass on a write the
// live database would turn down: a contact's other columns, and any History entry.
test("a contact's other columns and the History can't be written from the browser", async ({
  page,
}) => {
  const backend = await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.trake}/config`);
  const statuses = await page.evaluate(
    async ({ rest, clientId }) => {
      const send = async (path: string, method: string, body: unknown) =>
        (
          await fetch(rest + path, {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          })
        ).status;
      return [
        await send("client_contacts", "POST", {
          client_id: clientId,
          kind: "own_email",
          value: "owner@trake.example",
          status: "unconfirmed",
        }),
        await send("client_contacts?id=eq.1", "PATCH", { kind: "facade_email" }),
        await send("config_changes", "POST", {
          client_id: clientId,
          table_name: "clients",
          change: "changed",
        }),
      ];
    },
    { rest: "https://qvlbxkbnzshkpoogcdil.supabase.co/rest/v1/", clientId: CLIENT_IDS.trake },
  );
  expect(statuses).toEqual([403, 403, 403]);
  // Each was answered before evaluate returned.
  await expect.poll(() => backend.writes).toEqual([]);
  await expect(entries(page)).toHaveCount(0);
});

test("each Client the server read found starts its History with one entry for the read", async ({
  page,
}) => {
  await signedInWith(page, [], { client_contacts: SAMPLE });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  // Two addresses read, one entry.
  await expect(entries(page)).toHaveText([/Read from our servers, 29 Oct/]);
  await expect(history(page)).toContainText("Every change to this Client's config, newest first.");

  await page.goto(`/clients/${CLIENT_IDS.nuSunn}/config`);
  await expect(entries(page)).toHaveText([/Read from our servers, 29 Oct/]);

  // A Client the read found nothing for has no History yet.
  await page.goto(`/clients/${CLIENT_IDS.trake}/config`);
  await expect(history(page)).toContainText("None yet");
  await expect(entries(page)).toHaveCount(0);
});

test("renaming a Client shows in its History", async ({ page }) => {
  await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.northDallas}/config`);
  await page.getByLabel("Name of North Dallas Roofing").fill("Home Base Roofing");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(entries(page)).toHaveText([
    /Name changed from North Dallas Roofing to Home Base Roofing.*stefan@example\.com/,
  ]);
});

test("moving a CallSling company to another Client shows in both Clients' History", async ({
  page,
}) => {
  await signedInWith(page, []);
  await page.goto("/callsling");
  const picker = page.getByRole("combobox", { name: "Client for WB Roofing", exact: true });
  await picker.selectOption({ label: "Trake Construction" });
  await expect(picker).toBeEnabled();

  await page.goto(`/clients/${CLIENT_IDS.trake}/config`);
  await expect(entries(page)).toHaveText([
    /CallSling company added: Flying Cow Roofing \(Company 43373\).*stefan@example\.com/,
  ]);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  await expect(entries(page)).toHaveText([
    /CallSling company removed: Flying Cow Roofing \(Company 43373\).*stefan@example\.com/,
  ]);
});

// Review 1, F1: a contact changed elsewhere while its row is shown opens with the value it has
// now, so Save doesn't write the old one back.
test("Change opens the value the contacts last reloaded with", async ({ page }) => {
  const backend = await signedInWith(page, [], {
    client_contacts: [
      {
        client_id: CLIENT_IDS.flyingCow,
        kind: "own_email",
        value: "old@flyingcow.example",
        forwards_to: [],
        status: "confirmed",
        origin: "app",
        origin_date: "2026-11-04",
      },
    ],
  });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  const email = field(page, "Own email");
  await expect(email).toContainText("old@flyingcow.example");

  // Changed elsewhere; adding an Own phone here reloads the contacts.
  for (const contact of backend.tables.client_contacts)
    if (contact.kind === "own_email") contact.value = "new@flyingcow.example";
  const phone = field(page, "Own phone");
  await phone.getByLabel("Add an Own phone").fill("(214) 555-0100");
  await phone.getByRole("button", { name: "Add" }).click();
  await expect(email).toContainText("new@flyingcow.example");

  await email.getByRole("button", { name: "Change new@flyingcow.example" }).click();
  await expect(email.getByLabel("Own email new@flyingcow.example")).toHaveValue(
    "new@flyingcow.example",
  );
});

// Review 1, F2: the database answers 1000 rows a request, and a long History keeps its oldest.
test("a History longer than one read shows every entry", async ({ page }) => {
  const at = (minutes: number) => new Date(Date.UTC(2026, 9, 1) + minutes * 60_000).toISOString();
  const config_changes = Array.from({ length: 1001 }, (_, i) => ({
    id: i + 1,
    client_id: CLIENT_IDS.northDallas,
    table_name: "clients",
    row_id: CLIENT_IDS.northDallas,
    field: "flag",
    change: "changed" as const,
    before: null,
    after: `Flag ${i + 1}`,
    changed_by: null,
    changed_at: at(i),
  }));
  await signedInWith(page, [], { config_changes });
  await page.goto(`/clients/${CLIENT_IDS.northDallas}/config`);
  await expect(entries(page)).toHaveCount(1001);
  await expect(entries(page).first()).toContainText("Flag set to Flag 1001");
  await expect(entries(page).last()).toContainText("Flag set to Flag 1");
});

test("no config shows in a Client's view", async ({ page }) => {
  await signedInWith(page, [], { client_contacts: SAMPLE });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  const email = field(page, "Own email");
  await email.getByLabel("Add an Own email").fill("owner@flyingcow.example");
  await email.getByRole("button", { name: "Add" }).click();
  // The read, the Own email, and the Client as its own recipient (#116).
  await expect(entries(page)).toHaveCount(3);

  await page.getByRole("link", { name: "See its Messages" }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${CLIENT_IDS.flyingCow}$`));
  const view = page.locator("body");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Flying Cow Roofing");
  for (const text of [
    "owner@flyingcow.example",
    "info@flyingcow.example",
    "Own email",
    "Own phone",
    "Read from our servers",
  ])
    await expect(view).not.toContainText(text);
  await expect(page.getByRole("region", { name: "History" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Contacts" })).toHaveCount(0);
  await shot(page, "5-client-view");
});
