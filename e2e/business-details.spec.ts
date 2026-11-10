// #109: a Client's business details on its config page (trade, service area, owner's name), and an
// inactive Client marked on its config page and in the Clients list. The fake backend logs each
// write as the database's trigger does (supabase/migrations/*_client_business_details.sql). The
// values are made up. Screenshots go to .scratch/leads-dashboard/screens/109/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_IDS, E2E_NOW, fakeCall, fakeDelivery, signedInWith } from "./fake-backend";
import { leadRows, screenshots } from "./helpers";

const shot = screenshots(109);

// The fake backend stamps each change at noon Central on 4 Nov (E2E_CHANGED_AT).
test.use({ timezoneId: "America/Chicago" });

const details = (page: Page) => page.getByRole("region", { name: "Business details" });
const line = (page: Page, label: string) =>
  details(page).getByRole("group", { name: label, exact: true });
const entries = (page: Page) => page.getByRole("region", { name: "History" }).getByRole("listitem");

async function setDetail(page: Page, label: string, value: string) {
  const detail = line(page, label);
  await detail.getByRole("button", { name: `Change ${label}` }).click();
  await detail.getByLabel(`${label} of Flying Cow Roofing`).fill(value);
  await detail.getByRole("button", { name: "Save" }).click();
  await expect(detail.getByRole("button", { name: `Change ${label}` })).toBeVisible();
}

test("editing trade, service area and owner's name saves, and each shows in History with who and when", async ({
  page,
}) => {
  const backend = await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  for (const label of ["Trade", "Service area", "Owner's name"])
    await expect(line(page, label)).toContainText("None yet");
  await expect(line(page, "Status")).toContainText("Active");
  await shot(page, "1-none-yet", details(page));

  await setDetail(page, "Trade", "Roofing");
  await setDetail(page, "Service area", "Dallas–Fort Worth");
  await setDetail(page, "Owner's name", "Pat Example");
  await expect(line(page, "Trade")).toContainText("Roofing");
  await expect(line(page, "Service area")).toContainText("Dallas–Fort Worth");
  await expect(line(page, "Owner's name")).toContainText("Pat Example");

  // Changed, then cleared back to None yet.
  await setDetail(page, "Trade", "Roofing and gutters");
  await setDetail(page, "Owner's name", "  ");
  await expect(line(page, "Owner's name")).toContainText("None yet");

  await expect(entries(page)).toHaveText([
    /Owner's name cleared, was Pat Example.*stefan@example\.com.*4 Nov 2026, 12:00/,
    /Trade changed from Roofing to Roofing and gutters.*stefan@example\.com.*4 Nov 2026, 12:00/,
    /Owner's name set to Pat Example.*stefan@example\.com.*4 Nov 2026, 12:00/,
    /Service area set to Dallas–Fort Worth.*stefan@example\.com.*4 Nov 2026, 12:00/,
    /Trade set to Roofing.*stefan@example\.com.*4 Nov 2026, 12:00/,
  ]);
  await shot(page, "2-edited", details(page));
  await shot(page, "3-history", page.getByRole("region", { name: "History" }));

  // A blank detail is sent as none, which the database stores as None yet.
  await expect
    .poll(() => backend.writes.map((w) => [w.table, w.method, w.body]))
    .toEqual([
      ["clients", "PATCH", { trade: "Roofing" }],
      ["clients", "PATCH", { service_area: "Dallas–Fort Worth" }],
      ["clients", "PATCH", { owner_name: "Pat Example" }],
      ["clients", "PATCH", { trade: "Roofing and gutters" }],
      ["clients", "PATCH", { owner_name: null }],
    ]);

  // Saved, not just shown.
  await page.reload();
  await expect(line(page, "Service area")).toContainText("Dallas–Fort Worth");
  await expect(entries(page)).toHaveCount(5);
});

test("Flying Cow marked inactive shows as inactive on its config page and in the Clients list", async ({
  page,
}) => {
  await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const status = line(page, "Status");
  await status.getByRole("button", { name: "Mark inactive" }).click();
  await expect(status).toContainText("Inactive");
  await expect(status).toContainText("Its Messages are still captured and kept.");
  await expect(page.locator("header")).toContainText("We no longer work for this Client.");
  await expect(entries(page)).toHaveText([/Marked inactive.*stefan@example\.com/]);
  await shot(page, "4-inactive-config");

  await page.goto("/clients");
  const row = (name: string) => page.getByRole("row").filter({ hasText: name });
  await expect(row("Flying Cow Roofing")).toContainText("Inactive");
  await expect(row("Nu Sunn")).not.toContainText("Inactive");
  await shot(page, "5-inactive-list");

  // Marked active again, the mark goes.
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  await status.getByRole("button", { name: "Mark active" }).click();
  await expect(status).not.toContainText("Inactive");
  await expect(entries(page).first()).toContainText("Marked active");
  await page.goto("/clients");
  await expect(row("Flying Cow Roofing")).not.toContainText("Inactive");
});

test("an inactive Client's Messages still show in its view", async ({ page }) => {
  const at = Math.round(E2E_NOW.getTime() / 1000) - 3600;
  const call = fakeCall(1, ["Flying Cow Roofing", 43373], ["WB Roofing", 13082531]);
  await signedInWith(
    page,
    [fakeDelivery("d1", { ...call, timestamp: at }, "2026-10-17T00:00:00Z")],
    {},
  );
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  await line(page, "Status").getByRole("button", { name: "Mark inactive" }).click();
  await expect(line(page, "Status")).toContainText("Inactive");

  await page.getByRole("link", { name: "See its Messages" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Flying Cow Roofing");
  await expect(leadRows(page)).toHaveCount(1);
});

test("a Client with no Client site and no CallSling company still has every business detail", async ({
  page,
}) => {
  await signedInWith(page, []);
  // SVI Insurance Group has no CallSling company (*_clients.sql), and no Client has a site yet.
  await page.goto(`/clients/${CLIENT_IDS.svi}/config`);
  await expect(page.getByRole("region", { name: "CallSling" })).toContainText("No CallSling");
  for (const label of ["Status", "Trade", "Service area", "Owner's name"])
    await expect(line(page, label)).toBeVisible();
  await expect(line(page, "Trade").getByRole("button", { name: "Change Trade" })).toBeEnabled();
});
