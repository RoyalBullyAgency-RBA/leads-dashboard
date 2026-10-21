// #56: the Global page, and what each Client's config page shows from it. The settings are made-up
// samples in the shape of the copy from Client Contacts; the real ones live only in the database
// (#52, story 27). Screenshots go to .scratch/leads-dashboard/screens/56/ for the ticket.
import { expect, test, type Locator } from "@playwright/test";
import { CLIENT_IDS, signedInWith, type FakeGlobalSettings } from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(56);

const GLOBAL: FakeGlobalSettings = {
  forward_to: ["copies@agency.example"],
  client_contacts_version: 43,
  client_contacts_date: "2026-10-18",
};

const setting = (region: Locator, label: string) => region.getByRole("group", { name: label });

test("the Global page shows the global forward and the spam check, as of the copy", async ({
  page,
}) => {
  await signedInWith(page, [], { global_settings: [GLOBAL] });
  await page.goto("/clients");
  await page.getByRole("link", { name: "Global" }).first().click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Global");
  const settings = page.getByRole("region", { name: "Global settings" });
  await expect(settings).toContainText("Copied from Client Contacts v43, as of 18 Oct");

  const forward = setting(settings, "Forward every lead");
  await expect(forward).toContainText("copies@agency.example");
  await expect(forward).toContainText("Client Contacts");
  // Shown, not sent: the forward is set on each Facade on our server today.
  await expect(forward).toContainText(
    "Set on each Facade on our server today, so the app shows it but doesn't send it.",
  );

  const spam = setting(settings, "Spam check");
  await expect(spam).toContainText("Not yet");
  await expect(spam).toContainText("No Message is filtered today.");

  await expect(settings.getByRole("link", { name: "the Client Contacts page" })).toHaveAttribute(
    "href",
    /^https:\/\/claude\.ai\/artifact\//,
  );
  await shot(page, "1-global-page");
});

test("Flying Cow's config page shows what it gets from Global", async ({ page }) => {
  await signedInWith(page, [], { global_settings: [GLOBAL] });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const fromGlobal = page.getByRole("region", { name: "From Global" });
  await expect(fromGlobal).toContainText("Copied from Client Contacts v43, as of 18 Oct");
  await expect(setting(fromGlobal, "Forward every lead")).toContainText("copies@agency.example");
  await expect(setting(fromGlobal, "Spam check")).toContainText("Not yet");
  await shot(page, "2-flying-cow-from-global", fromGlobal);

  await fromGlobal.getByRole("link", { name: "See the Global page" }).click();
  await expect(page).toHaveURL(/\/global$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Global");
});

test("before Global is copied, both pages say so and show no forward", async ({ page }) => {
  await signedInWith(page, []);
  await page.goto("/global");

  const settings = page.getByRole("region", { name: "Global settings" });
  await expect(settings).toContainText("Nothing copied from Client Contacts yet");
  await expect(setting(settings, "Forward every lead")).toContainText("None yet");
  await expect(setting(settings, "Spam check")).toContainText("Not yet");

  await page.goto(`/clients/${CLIENT_IDS.trake}/config`);
  const fromGlobal = page.getByRole("region", { name: "From Global" });
  await expect(fromGlobal).toContainText("Nothing copied from Client Contacts yet");
  await expect(setting(fromGlobal, "Forward every lead")).toContainText("None yet");
});

test("nothing on the Global page can change a setting, and browsing writes nothing", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], { global_settings: [GLOBAL] });
  await page.goto("/global");
  const settings = page.getByRole("region", { name: "Global settings" });
  await expect(setting(settings, "Forward every lead")).toContainText("copies@agency.example");
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(settings.getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Save/ })).toHaveCount(0);

  for (const clientId of [CLIENT_IDS.flyingCow, CLIENT_IDS.art, CLIENT_IDS.trinity]) {
    await page.goto(`/clients/${clientId}/config`);
    const fromGlobal = page.getByRole("region", { name: "From Global" });
    await expect(setting(fromGlobal, "Forward every lead")).toContainText("copies@agency.example");
    await expect(fromGlobal.getByRole("textbox")).toHaveCount(0);
    await expect(fromGlobal.getByRole("button")).toHaveCount(0);
  }
  expect(backend.writes).toEqual([]);
});

test("on a phone, the Global page still reads", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedInWith(page, [], { global_settings: [GLOBAL] });
  await page.goto("/global");
  await expect(page.getByRole("region", { name: "Global settings" })).toContainText(
    "copies@agency.example",
  );
  await shot(page, "3-phone");
});
