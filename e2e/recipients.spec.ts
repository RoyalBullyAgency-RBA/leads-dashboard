// #116: a Client's recipients on its config page: its own, added, changed, switched and removed,
// and every Global recipient "from Global", with one switch: off for this Client. The fake backend
// adds the Client as its own recipient when its first Own email is added, and logs each change, as
// the database's triggers do (*_client_recipients.sql). The values are made up: real ones live only
// in the database (#52, story 27). Screenshots go to .scratch/leads-dashboard/screens/116/.
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_IDS, signedInWith, type FakeGlobalSettings } from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(116);

// The fake backend stamps each change at noon Central on 4 Nov (E2E_CHANGED_AT).
test.use({ timezoneId: "America/Chicago" });

const GLOBAL: FakeGlobalSettings = {
  forward_to: ["copies@agency.example"],
  origin: "server read",
  origin_date: "2026-10-29",
};

const recipients = (page: Page) => page.getByRole("region", { name: "Recipients" });
const own = (page: Page, name: string) =>
  recipients(page).getByRole("list", { name: "Its own" }).getByRole("listitem", { name });
const fromGlobal = (page: Page, name: string) =>
  recipients(page).getByRole("list", { name: "From Global" }).getByRole("listitem", { name });
const addForm = (page: Page) => recipients(page).getByRole("form", { name: "Add a recipient" });
const entries = (page: Page) => page.getByRole("region", { name: "History" }).getByRole("listitem");

test("with an Own email set, Flying Cow's config page lists the Client and Michael from Global; with none, only Michael", async ({
  page,
}) => {
  await signedInWith(page, [], { global_settings: [GLOBAL] });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  await expect(recipients(page)).toContainText("None of its own yet");
  const michael = fromGlobal(page, "Michael");
  await expect(michael).toContainText("email copies@agency.example");
  await expect(michael).toContainText("every Channel");
  await expect(michael).toContainText("from Global");
  await expect(michael).toContainText("On");
  await expect(michael).not.toContainText("Off for this Client");
  await expect(recipients(page)).toContainText(
    "Who gets this Client's Messages. Nothing is sent by these settings yet.",
  );
  await shot(page, "1-only-michael", recipients(page));

  const ownEmail = page.getByRole("region", { name: "Contacts" }).getByRole("group", {
    name: "Own email",
  });
  await ownEmail.getByLabel("Add an Own email").fill("owner@flyingcow.example");
  await ownEmail.getByRole("button", { name: "Add" }).click();

  const theClient = own(page, "the Client");
  await expect(theClient).toContainText("email owner@flyingcow.example");
  await expect(theClient).toContainText("form");
  await expect(theClient).toContainText("On");
  await expect(fromGlobal(page, "Michael")).toContainText("every Channel");
  await expect(entries(page).first()).toHaveText(
    /Recipient added: the Client · email owner@flyingcow\.example · form · on.*stefan@example\.com.*4 Nov 2026, 12:00/,
  );
  await expect(entries(page).nth(1)).toContainText("Own email added: owner@flyingcow.example");
  await shot(page, "2-the-client-and-michael", recipients(page));
});

test("Flying Cow's first Own email adds the Client beside a recipient staff added before it", async ({
  page,
}) => {
  await signedInWith(page, [], {
    global_settings: [GLOBAL],
    recipients: [
      {
        id: "00000000-0000-0000-0000-0000000f0116",
        client_id: CLIENT_IDS.flyingCow,
        name: "Office",
        how: "text",
        address: "(214) 555-0160",
        channels: ["text"],
        switched_on: true,
        created_at: "2026-11-01T12:00:00.000Z",
      },
    ],
  });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  await expect(own(page, "Office")).toContainText("text (214) 555-0160");

  const ownEmail = page.getByRole("region", { name: "Contacts" }).getByRole("group", {
    name: "Own email",
  });
  await ownEmail.getByLabel("Add an Own email").fill("owner@flyingcow.example");
  await ownEmail.getByRole("button", { name: "Add" }).click();

  await expect(own(page, "the Client")).toContainText("email owner@flyingcow.example");
  await expect(own(page, "Office")).toContainText("text (214) 555-0160");
});

// Review 2 of #163, F3: an Own email saved outside the app that isn't an address gives no recipient;
// correcting it with Change → Save does, and the list shows it without a reload.
test("correcting Flying Cow's Own email into an address adds the Client to its recipients", async ({
  page,
}) => {
  await signedInWith(page, [], {
    global_settings: [GLOBAL],
    client_contacts: [
      {
        client_id: CLIENT_IDS.flyingCow,
        kind: "own_email",
        value: "owner.flyingcow.example",
        forwards_to: [],
        status: "confirmed",
        origin: "app",
        origin_date: "2026-11-01",
      },
    ],
  });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  await expect(recipients(page)).toContainText("None of its own yet");

  const ownEmail = page.getByRole("region", { name: "Contacts" }).getByRole("group", {
    name: "Own email",
  });
  await ownEmail.getByRole("button", { name: "Change owner.flyingcow.example" }).click();
  await ownEmail
    .getByRole("textbox", { name: "Own email owner.flyingcow.example" })
    .fill("owner@flyingcow.example");
  await ownEmail.getByRole("button", { name: "Save" }).click();

  const theClient = own(page, "the Client");
  await expect(theClient).toContainText("email owner@flyingcow.example");
  await expect(theClient).toContainText("form");
  await expect(entries(page).first()).toHaveText(
    /Recipient added: the Client · email owner@flyingcow\.example · form · on.*stefan@example\.com/,
  );
});

test("switching Michael off for Flying Cow saves, shows in History, and leaves him on for every other Client", async ({
  page,
}) => {
  await signedInWith(page, [], { global_settings: [GLOBAL] });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const michael = fromGlobal(page, "Michael");
  await michael.getByRole("button", { name: "Switch Michael off for this Client" }).click();
  await expect(michael).toContainText("Off for this Client");
  await expect(michael).not.toContainText("On");
  await expect(
    michael.getByRole("button", { name: "Switch Michael back on for this Client" }),
  ).toBeVisible();
  await expect(entries(page).first()).toHaveText(
    /From Global changed from Michael \(on\) to Michael \(off\).*stefan@example\.com.*4 Nov 2026, 12:00/,
  );
  await shot(page, "3-michael-off-here", recipients(page));

  await page.goto(`/clients/${CLIENT_IDS.nuSunn}/config`);
  const atNuSunn = fromGlobal(page, "Michael");
  await expect(atNuSunn).toContainText("from Global");
  await expect(atNuSunn).not.toContainText("Off for this Client");
  await expect(
    atNuSunn.getByRole("button", { name: "Switch Michael off for this Client" }),
  ).toBeVisible();
  await expect(entries(page)).toHaveCount(0);

  await page.goto("/global");
  const onGlobal = page
    .getByRole("region", { name: "Global settings" })
    .getByRole("listitem", { name: "Michael", exact: true });
  await expect(onGlobal).toContainText("On");
  await expect(onGlobal).not.toContainText("Off");

  // And back on for Flying Cow.
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  await fromGlobal(page, "Michael")
    .getByRole("button", { name: "Switch Michael back on for this Client" })
    .click();
  await expect(fromGlobal(page, "Michael")).not.toContainText("Off for this Client");
  await expect(entries(page).first()).toContainText(
    "From Global changed from Michael (off) to Michael (on)",
  );
});

test("adding a recipient with a malformed address is refused with a message", async ({ page }) => {
  const backend = await signedInWith(page, [], { global_settings: [GLOBAL] });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  await expect(fromGlobal(page, "Michael")).toBeVisible();

  const add = addForm(page);
  await add.getByLabel("Name").fill("Office");
  await add.getByLabel("Email address").fill("office.flyingcow.example");
  await add.getByRole("button", { name: "Add recipient" }).click();
  await expect(add.getByRole("alert")).toHaveText("That isn't an email address.");
  await shot(page, "4-refused", add);

  await add.getByLabel("How").selectOption("text");
  await add.getByLabel("Phone number").fill("555-0160");
  await add.getByRole("button", { name: "Add recipient" }).click();
  await expect(add.getByRole("alert")).toHaveText("A phone number needs at least 10 digits.");

  await expect(recipients(page)).toContainText("None of its own yet");
  await expect.poll(() => backend.writes).toEqual([]);
});

test("a Client's own recipient is added, changed, switched off and removed, each in History", async ({
  page,
}) => {
  await signedInWith(page, [], { global_settings: [GLOBAL] });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const add = addForm(page);
  await add.getByLabel("Name").fill("Office");
  await add.getByLabel("How").selectOption("text");
  await add.getByLabel("Phone number").fill("(214) 555-0160");
  for (const channel of ["email", "form", "chat"])
    await add.getByLabel(channel, { exact: true }).uncheck();
  await add.getByRole("button", { name: "Add recipient" }).click();
  const office = own(page, "Office");
  await expect(office).toContainText("text (214) 555-0160");
  await expect(office).toContainText("call, text");

  await office.getByRole("button", { name: "Change Office" }).click();
  const edit = recipients(page).getByRole("form", { name: "Change Office" });
  await edit.getByLabel("call", { exact: true }).uncheck();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(office).toContainText("· text");

  await office.getByRole("button", { name: "Switch Office off" }).click();
  await expect(office).toContainText("Off");

  await office.getByRole("button", { name: "Remove Office" }).click();
  await expect(recipients(page)).toContainText("None of its own yet");

  await expect(entries(page)).toHaveText([
    /Recipient removed: Office · text \(214\) 555-0160 · text · off.*stefan@example\.com/,
    /Recipient on or off changed from Office \(on\) to Office \(off\).*stefan@example\.com/,
    /Recipient Channels changed from Office \(call, text\) to Office \(text\).*stefan@example\.com/,
    /Recipient added: Office · text \(214\) 555-0160 · call, text · on.*stefan@example\.com/,
  ]);
  await shot(page, "5-history", page.getByRole("region", { name: "History" }));
});
