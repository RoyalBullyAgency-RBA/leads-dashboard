// #56, #115: the Global page, where the Global recipients are set, and what each Client's config
// page shows from it. The fake backend seeds Michael from the Global forward the server read found
// (#122) and logs each change as the database's trigger does (*_global_recipients.sql). The
// settings are made-up samples; the real ones live only in the database (#52, story 27).
// Screenshots go to .scratch/leads-dashboard/screens/115/ for the ticket.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { CLIENT_IDS, signedInWith, type FakeGlobalSettings } from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(115);

// The fake backend stamps each change at noon Central on 4 Nov (E2E_CHANGED_AT).
test.use({ timezoneId: "America/Chicago" });

const GLOBAL: FakeGlobalSettings = {
  forward_to: ["copies@agency.example"],
  origin: "server read",
  origin_date: "2026-10-29",
};

const setting = (region: Locator, label: string) => region.getByRole("group", { name: label });
const recipients = (page: Page) =>
  setting(page.getByRole("region", { name: "Global settings" }), "Global recipients");
const recipient = (page: Page, name: string) =>
  recipients(page).getByRole("listitem", { name, exact: true });
const entries = (page: Page) => page.getByRole("region", { name: "History" }).getByRole("listitem");
const addForm = (page: Page) => page.getByRole("form", { name: "Add a Global recipient" });
// A Client's config page lists the Global recipients under its Recipients (#116).
const clientFromGlobal = (page: Page) =>
  page.getByRole("region", { name: "Recipients" }).getByRole("list", { name: "From Global" });

test("the Global page lists Michael, seeded from the server read, with every Channel, on", async ({
  page,
}) => {
  await signedInWith(page, [], { global_settings: [GLOBAL] });
  await page.goto("/clients");
  await page.getByRole("link", { name: "Global" }).first().click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Global");
  const michael = recipient(page, "Michael");
  await expect(michael).toContainText("email copies@agency.example");
  await expect(michael).toContainText("every Channel");
  await expect(michael).toContainText("On");
  await expect(recipients(page)).toContainText(
    "Michael was first set from the forward our servers had on 29 Oct.",
  );
  await expect(recipients(page)).toContainText(
    "Nothing is sent by these settings yet: today's forward is still set on each Facade on our server.",
  );

  const spam = setting(page.getByRole("region", { name: "Global settings" }), "Spam check");
  await expect(spam).toContainText("Not yet");
  await expect(spam).toContainText("No Message is filtered today.");

  await expect(entries(page)).toHaveText([
    /Recipient added: Michael · email copies@agency\.example · call, text, email, form, chat · on.*Outside the app/,
  ]);
  await shot(page, "1-global-page");
});

test("adding a Global recipient, changing one's Channels and switching one off saves, and each shows in History", async ({
  page,
}) => {
  await signedInWith(page, [], { global_settings: [GLOBAL] });
  await page.goto("/global");
  await expect(recipient(page, "Michael")).toBeVisible();

  const add = addForm(page);
  await add.getByLabel("Name").fill("Sam");
  await add.getByLabel("How").selectOption("text");
  await add.getByLabel("Phone number").fill("(214) 555-0199");
  for (const channel of ["email", "form", "chat"])
    await add.getByLabel(channel, { exact: true }).uncheck();
  await add.getByRole("button", { name: "Add recipient" }).click();
  const sam = recipient(page, "Sam");
  await expect(sam).toContainText("text (214) 555-0199");
  await expect(sam).toContainText("call, text");
  await expect(add.getByLabel("Name")).toHaveValue("");

  const michael = recipient(page, "Michael");
  await michael.getByRole("button", { name: "Change Michael" }).click();
  const edit = page.getByRole("form", { name: "Change Michael" });
  for (const channel of ["call", "text", "chat"])
    await edit.getByLabel(channel, { exact: true }).uncheck();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(michael).toContainText("email, form");

  await michael.getByRole("button", { name: "Switch Michael off" }).click();
  await expect(michael).toContainText("Off");
  await expect(michael.getByRole("button", { name: "Switch Michael on" })).toBeVisible();

  await expect(entries(page)).toHaveText([
    /Recipient on or off changed from Michael \(on\) to Michael \(off\).*stefan@example\.com.*4 Nov 2026, 12:00/,
    /Recipient Channels changed from Michael \(call, text, email, form, chat\) to Michael \(email, form\).*stefan@example\.com.*4 Nov 2026, 12:00/,
    /Recipient added: Sam · text \(214\) 555-0199 · call, text · on.*stefan@example\.com.*4 Nov 2026, 12:00/,
    /Recipient added: Michael · email copies@agency\.example.*Outside the app/,
  ]);
  await shot(page, "2-edited", recipients(page));
  await shot(page, "3-history", page.getByRole("region", { name: "History" }));

  // Still the Global recipients' on every Client's page.
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  const fromGlobal = clientFromGlobal(page);
  await expect(fromGlobal.getByRole("listitem", { name: "Sam" })).toContainText("call, text");
  await expect(fromGlobal.getByRole("listitem", { name: "Michael" })).toContainText("Off");
});

test("a malformed email address or phone number is refused on save with a message", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], { global_settings: [GLOBAL] });
  await page.goto("/global");
  await expect(recipient(page, "Michael")).toBeVisible();

  const add = addForm(page);
  await add.getByLabel("Name").fill("Sam");
  await add.getByLabel("Email address").fill("sam.agency.example");
  await add.getByRole("button", { name: "Add recipient" }).click();
  await expect(add.getByRole("alert")).toHaveText("That isn't an email address.");
  await shot(page, "4-refused", add);

  await add.getByLabel("How").selectOption("text");
  await add.getByLabel("Phone number").fill("555-0199");
  await add.getByRole("button", { name: "Add recipient" }).click();
  await expect(add.getByRole("alert")).toHaveText("A phone number needs at least 10 digits.");

  await recipient(page, "Michael").getByRole("button", { name: "Change Michael" }).click();
  const edit = page.getByRole("form", { name: "Change Michael" });
  await edit.getByLabel("Email address").fill("copies@agency");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit.getByRole("alert")).toHaveText("That isn't an email address.");

  await edit.getByRole("button", { name: "Cancel" }).click();
  await expect(recipient(page, "Michael")).toContainText("email copies@agency.example");
  await expect(entries(page)).toHaveCount(1);
  await expect.poll(() => backend.writes).toEqual([]);
});

test("Flying Cow's config page shows the Global recipients from Global, changed only on the Global page", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], { global_settings: [GLOBAL] });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  // Only whether one is off for this Client is set on the Client's page (#116).
  const michael = clientFromGlobal(page).getByRole("listitem", { name: "Michael" });
  await expect(michael).toContainText("email copies@agency.example");
  await expect(michael).toContainText("every Channel");
  await expect(michael).toContainText("from Global");
  await expect(michael.getByRole("button")).toHaveText(["Switch off for this Client"]);

  const fromGlobal = page.getByRole("region", { name: "From Global" });
  await expect(setting(fromGlobal, "Spam check")).toContainText("Not yet");
  await expect(fromGlobal.getByRole("textbox")).toHaveCount(0);
  await expect(fromGlobal.getByRole("button")).toHaveCount(0);
  await shot(page, "5-flying-cow-from-global", fromGlobal);

  await fromGlobal.getByRole("link", { name: "See the Global page" }).click();
  await expect(page).toHaveURL(/\/global$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Global");
  await expect.poll(() => backend.writes).toEqual([]);
});

test("before Global is read, both pages say there is no Global recipient yet", async ({ page }) => {
  await signedInWith(page, []);
  await page.goto("/global");
  await expect(recipients(page)).toContainText("None yet");
  await expect(recipients(page)).not.toContainText("first set from the forward");
  await expect(entries(page)).toHaveCount(0);

  await page.goto(`/clients/${CLIENT_IDS.trake}/config`);
  const listed = page.getByRole("region", { name: "Recipients" });
  await expect(listed).toContainText("None of its own yet");
  await expect(listed.getByRole("list", { name: "From Global" })).toHaveCount(0);
});

test("on a phone, the Global page still reads", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedInWith(page, [], { global_settings: [GLOBAL] });
  await page.goto("/global");
  await expect(recipient(page, "Michael")).toContainText("copies@agency.example");
  await shot(page, "6-global-phone");
});
