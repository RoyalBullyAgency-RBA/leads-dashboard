// #31: Unassigned in the agency view. Messages from CallSling companies no Client is linked to, and
// deliveries the app couldn't read, wait here with the same table and details as a Client's view.
// Screenshots go to .scratch/leads-dashboard/screens/31/ for the ticket.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { CLIENT_IDS, fakeDelivery, seededCompanies, signedInWith } from "./fake-backend";

// The shape of the real `user.call` delivery of 2026-10-17, with made-up numbers.
function call(id: number, company: [string, number], campaign: [string, number]) {
  return {
    event: "user.call",
    timestamp: 1792254678 - id * 3600,
    call: {
      call_id: id,
      call_duration: 95,
      caller_phone_number: `+1555010030${id}`,
      call_date: "2026-10-17 12:31:09",
      call_status: "completed",
      caller_city: null,
      caller_country: null,
      caller_state: null,
      direction: "Inbound",
      tracking_phone_number: `+1555010080${id}`,
      recording_url: `https://callsling.com/recording-${id}`,
      tracking_number_id: 20165000 + id,
      company: { company_name: company[0], company_id: company[1] },
      campaign: { campaign_name: campaign[0], campaign_id: campaign[1] },
    },
  };
}

// Flying Cow is linked; Drainiacz is in the table but its link is taken off below; "Someone new"
// isn't in the table at all; and a text the app can't read yet (#25).
const linked = fakeDelivery(
  "cow",
  call(1, ["Flying Cow Roofing", 50001], ["WB Roofing", 13082531]),
  "2026-10-17T15:31:20Z",
);
const unlinked = fakeDelivery(
  "drainiacz",
  call(2, ["Drainiacz", 50004], ["Drainiacz", 13082853]),
  "2026-10-17T14:31:20Z",
);
const unknown = fakeDelivery(
  "stray",
  call(3, ["Someone new", 50003], ["New campaign", 999]),
  "2026-10-17T13:31:20Z",
);
const unreadable = fakeDelivery(
  "text",
  { event: "user.sms", timestamp: 1792200000, sms: { body: "Made-up text" } },
  "2026-10-17T01:20:00Z",
);

const drainiaczUnlinked = () =>
  seededCompanies().map((c) => (c.campaign_id === "13082853" ? { ...c, client_id: null } : c));

async function shot(page: Page, name: string) {
  await page.waitForTimeout(300); // let colour transitions finish
  await page.screenshot({ path: `.scratch/leads-dashboard/screens/31/${name}.png` });
}

const navLink = (page: Page, name: string) =>
  page.locator("nav").getByRole("link", { name: new RegExp(`^${name}`) });

// The count beside a page's link in the agency navigation, and how it is coloured. A plain count
// on a page that isn't open looks like any other; Clients' count is the plain one to compare with.
const badge = (link: Locator) => link.locator("span").last();
const background = (badge: Locator) =>
  badge.evaluate((element) => getComputedStyle(element).backgroundColor);

test("Unassigned lists unlinked and unknown companies' Messages and unread deliveries, with its count highlighted", async ({
  page,
}) => {
  await signedInWith(page, [linked, unlinked, unknown, unreadable], {
    callsling_companies: drainiaczUnlinked(),
  });
  await page.goto("/clients");

  const unassigned = navLink(page, "Unassigned");
  await expect(badge(unassigned)).toHaveText("3");
  const highlighted = await background(badge(unassigned));
  await shot(page, "1-agency-nav-count");

  await unassigned.click();
  await expect(page).toHaveURL(/\/unassigned$/);
  await expect(page.locator("h1")).toHaveText("Unassigned");
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("+15550100302");
  await expect(rows.nth(0)).toContainText("Drainiacz");
  await expect(rows.nth(1)).toContainText("+15550100303");
  await expect(rows.nth(1)).toContainText("New campaign");
  await expect(rows.nth(2)).toContainText("Couldn't read: Not a call");
  await expect(page.locator("tbody")).not.toContainText("+15550100301");
  // Highlighted, on the Clients list and on its own page alike.
  expect(highlighted).not.toBe(await background(badge(navLink(page, "Clients"))));
  await expect(badge(unassigned)).toHaveText("3");
  expect(await background(badge(unassigned))).toBe(highlighted);
  await shot(page, "2-unassigned");

  await rows.nth(0).click();
  await expect(page.locator("aside")).toContainText("Everything CallSling sent");
  await expect(page.locator("aside")).toContainText("Drainiacz");

  await rows.nth(2).click();
  await expect(page.locator("aside")).toContainText("Couldn't read this delivery");
  await expect(page.locator("aside")).toContainText("sms.body");
  // The unread row spans the same columns as the header, so its time sits under "When".
  const widths = await page.locator("table").evaluate((table) => ({
    header: table.querySelectorAll("thead th").length,
    row: [...table.querySelectorAll("tbody tr:last-child td")].reduce(
      (sum, cell) => sum + (cell as HTMLTableCellElement).colSpan,
      0,
    ),
  }));
  expect(widths.row).toBe(widths.header);
  await shot(page, "3-unread-delivery");
});

test("an unlinked company's Messages are in no Client's view", async ({ page }) => {
  await signedInWith(page, [linked, unlinked, unknown, unreadable], {
    callsling_companies: drainiaczUnlinked(),
  });

  await page.goto(`/clients/${CLIENT_IDS.drainiacz}`);
  await expect(page.locator("h1")).toHaveText("Drainiacz");
  await expect(page.getByText("No Messages yet")).toBeVisible();

  await page.goto(`/clients/${CLIENT_IDS.flyingCow}`);
  await expect(page.locator("h1")).toHaveText("Flying Cow Roofing");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody")).toContainText("+15550100301");
});

test("with nothing unassigned, the page says so and the count isn't highlighted", async ({
  page,
}) => {
  await signedInWith(page, [linked]);
  await page.goto("/clients");

  const unassigned = navLink(page, "Unassigned");
  await expect(badge(unassigned)).toHaveText("0");
  const zero = await background(badge(unassigned));

  await unassigned.click();
  await expect(page.locator("h1")).toHaveText("Unassigned");
  expect(zero).toBe(await background(badge(navLink(page, "Clients"))));
  await expect(page.getByText("Nothing is waiting to be assigned.")).toBeVisible();
  await expect(page.locator("table")).toHaveCount(0);
  await shot(page, "4-nothing-unassigned");
});
