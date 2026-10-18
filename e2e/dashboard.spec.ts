// #23: stored CallSling calls in the dashboard, by client and campaign, with details alongside.
// Screenshots go to test-results/screens/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import { fakeDelivery, signedInWith } from "./fake-backend";

// The real `user.call` delivery of 2026-10-17 as stored, with the other party's number replaced.
const realCall = {
  event: "user.call",
  timestamp: 1792254678,
  call: {
    call_id: 43335931,
    call_duration: null,
    caller_phone_number: "+15550100148",
    call_date: "2026-10-17 12:31:09",
    call_status: "completed",
    caller_city: null,
    caller_country: null,
    caller_state: null,
    direction: "Outbound",
    tracking_phone_number: "+19728469992",
    recording_url: "https://callsling.com/recording-43335931",
    tracking_number_id: 20165050,
    company: { company_name: "RoyalBully Agency", company_id: 36147 },
    campaign: { campaign_name: "RoyalBully Agency", campaign_id: 13074392 },
  },
};

const realDelivery = fakeDelivery("real", realCall, "2026-10-17T16:31:19.916Z");

function madeUpCall(id: number, company: [string, number], campaign: [string, number], extra = {}) {
  return {
    ...realCall,
    timestamp: realCall.timestamp - id * 3600,
    call: {
      ...realCall.call,
      call_id: id,
      direction: "Inbound",
      caller_phone_number: `+1555010020${id}`,
      tracking_phone_number: `+1555010090${id}`,
      company: { company_name: company[0], company_id: company[1] },
      campaign: { campaign_name: campaign[0], campaign_id: campaign[1] },
      ...extra,
    },
  };
}

async function shot(page: Page, name: string) {
  await page.waitForTimeout(300); // let colour transitions finish
  await page.screenshot({ path: `test-results/screens/${name}.png` });
}

test("the real call shows once under its client and campaign, with its details", async ({
  page,
}) => {
  // CallSling sending the same call twice still shows it once.
  await signedInWith(page, [realDelivery, { ...realDelivery, id: "again" }]);
  await page.goto("/dashboard");

  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Call · Outbound");
  await expect(rows.first()).toContainText("+15550100148");
  await expect(rows.first()).toContainText("+19728469992");
  await expect(rows.first()).toContainText("Oct 17, 11:31 AM");
  const sidebar = page.locator("nav");
  await expect(sidebar.getByRole("button", { name: /RoyalBully Agency/ })).toHaveCount(2);
  await shot(page, "1-real-call-list");

  await rows.first().click();
  const details = page.locator("aside");
  await expect(details).toContainText("Everything CallSling sent");
  await expect(details).toContainText("call.tracking_number_id");
  // The second copy isn't a second row, but it isn't hidden either.
  await expect(details).toContainText("Sent earlier for this call");
  await expect(details.getByRole("link", { name: /Open recording/ })).toHaveAttribute(
    "href",
    "https://callsling.com/recording-43335931",
  );
  await shot(page, "2-real-call-details");
});

test("calls group by client, and a delivery it can't read is listed and marked", async ({
  page,
}) => {
  await signedInWith(page, [
    realDelivery,
    fakeDelivery(
      "a",
      madeUpCall(1, ["Flying Cow Roofing", 2], ["WB Roofing", 20], { call_duration: 184 }),
      "2026-10-17T15:31:20Z",
    ),
    fakeDelivery(
      "b",
      madeUpCall(2, ["Flying Cow Roofing", 2], ["Flying Cow Google Ads", 21], {
        call_status: "no-answer",
        call_duration: 0,
      }),
      "2026-10-17T14:31:20Z",
    ),
    fakeDelivery(
      "text",
      { event: "user.sms", timestamp: 1792200000, sms: { body: "Made-up text" } },
      "2026-10-17T01:20:00Z",
    ),
  ]);
  await page.goto("/dashboard");

  await expect(page.locator("tbody tr")).toHaveCount(4);
  await expect(page.locator("tbody")).toContainText("Couldn't read: Not a call");
  await shot(page, "3-all-messages");

  await page
    .locator("nav")
    .getByRole("button", { name: /Flying Cow Roofing/ })
    .click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await expect(page.locator("h1")).toHaveText("Flying Cow Roofing");
  await shot(page, "4-one-client");

  await page
    .locator("nav")
    .getByRole("button", { name: /Couldn't read/ })
    .click();
  await page.locator("tbody tr").first().click();
  await expect(page.locator("aside")).toContainText("sms.body");
  // The row spans the same columns as the header, so its time sits under "When".
  const widths = await page.locator("table").evaluate((table) => ({
    header: table.querySelectorAll("thead th").length,
    row: [...table.querySelectorAll("tbody tr:first-child td")].reduce(
      (sum, cell) => sum + (cell as HTMLTableCellElement).colSpan,
      0,
    ),
  }));
  expect(widths.row).toBe(widths.header);
  await shot(page, "5-unread-delivery");
});

test("All messages clears the chosen client", async ({ page }) => {
  await signedInWith(page, [
    realDelivery,
    fakeDelivery(
      "a",
      madeUpCall(1, ["Flying Cow Roofing", 2], ["WB Roofing", 20]),
      "2026-10-17T15:31:20Z",
    ),
  ]);
  await page.goto("/dashboard");
  await expect(page.locator("tbody tr")).toHaveCount(2);

  await page
    .locator("nav")
    .getByRole("button", { name: /Flying Cow Roofing/ })
    .click();
  await expect(page.locator("tbody tr")).toHaveCount(1);

  await page.locator("nav").getByRole("link", { name: "All messages" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
});

test("more than one page of deliveries all show", async ({ page }) => {
  const many = Array.from({ length: 1001 }, (_, i) =>
    fakeDelivery(
      `d${i}`,
      madeUpCall(i + 10, ["RoyalBully Agency", 36147], ["RoyalBully Agency", 13074392]),
      new Date(Date.UTC(2026, 9, 17) - i * 60_000).toISOString(),
    ),
  );
  await signedInWith(page, many);
  await page.goto("/dashboard");

  await expect(page.locator("tbody tr")).toHaveCount(1001);
});
