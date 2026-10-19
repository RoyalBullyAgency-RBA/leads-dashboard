// #44: past Call Reports imports listed on the CallSling page, and removing one. Removal is a soft
// remove: the import stays listed, marked with who removed it and when, and its calls leave every
// view unless another live import or the webhook also has them. The uploads and the removal go to
// the real import handler over an in-memory store, whose writes land in the fake tables the views
// read. Made-up fixture data only (src/test/fixtures/call-reports.ts).
import { expect, test, type Page } from "@playwright/test";
import { FIXTURE_ROWS, callReportsCsv, callRow } from "../src/test/fixtures/call-reports";
import { CLIENT_IDS, signedInWith } from "./fake-backend";
import { screenshots } from "./helpers";
import { importsInto, storedImport, testCallRow, webhookTestCall } from "./import-store";

const shot = screenshots(44);

const picker = (page: Page) => page.getByLabel("Choose a Call Reports CSV");
const csvFile = (name: string, csv: string) => ({
  name,
  mimeType: "text/csv",
  buffer: Buffer.from(csv, "utf8"),
});
const pastImports = (page: Page) => page.getByRole("list", { name: "Past imports" });
const pastImport = (page: Page, fileName: string) =>
  pastImports(page).getByRole("listitem").filter({ hasText: fileName });
const unassignedCount = (page: Page) =>
  page
    .locator("nav")
    .getByRole("link", { name: /^Unassigned/ })
    .locator("span")
    .last();

// A call whose campaign the companies table doesn't know, so it waits in Unassigned.
const unknownCampaignRow = callRow(90000106, { Company: "Fresh Paint Spring" });

test("an import is removed after confirming on the page, and its calls leave every view unless another source has them", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  const backend = await signedInWith(page, [webhookTestCall]);
  const store = importsInto(backend, { webhookCallIds: ["43335931"] });

  // The fixture, with the webhook's test call and a call on an unknown campaign; then an
  // overlapping file that also has one of its Flying Cow calls.
  await page.goto("/callsling");
  await picker(page).setInputFiles(
    csvFile(
      "call-reports-fixture.csv",
      callReportsCsv([...FIXTURE_ROWS, testCallRow, unknownCampaignRow]),
    ),
  );
  await expect(page.getByRole("region", { name: "Import result" })).toContainText("7 rows read");
  await picker(page).setInputFiles(
    csvFile("call-reports-overlap.csv", callReportsCsv([FIXTURE_ROWS[0]!])),
  );
  await expect(page.getByRole("region", { name: "Import result" })).toContainText("1 row read");

  // Both listed, newest first, with when, who, the file name and its counts.
  await expect(pastImports(page).getByRole("listitem")).toHaveCount(2);
  await expect(pastImports(page).getByRole("listitem").first()).toContainText(
    "call-reports-overlap.csv",
  );
  const fixture = pastImport(page, "call-reports-fixture.csv");
  await expect(fixture).toContainText("Uploaded Oct 19, 7:01 AM by stefan@example.com");
  await expect(fixture).toContainText(
    "7 rows read · 6 added · 0 updated · 1 already here · 0 unreadable",
  );
  await expect(pastImport(page, "call-reports-overlap.csv")).toContainText(
    "1 row read · 0 added · 0 updated · 1 already here · 0 unreadable",
  );
  await expect(unassignedCount(page)).toHaveText("1");
  await shot(page, "1-past-imports", pastImports(page));

  await page.goto(`/clients/${CLIENT_IDS.flyingCow}`);
  await expect(page.locator("header")).toContainText("2 calls, newest first");
  await shot(page, "2-client-view-before-removal");

  // Remove asks on the page first; keeping it changes nothing.
  await page.goto("/callsling");
  await fixture.getByRole("button", { name: "Remove" }).click();
  const confirm = fixture.getByRole("group", { name: "Confirm removal" });
  await expect(confirm).toContainText("Remove call-reports-fixture.csv?");
  await confirm.getByRole("button", { name: "Keep it" }).click();
  await expect(confirm).toHaveCount(0);
  expect(store.imports.every((i) => i.removedAt === null)).toBe(true);

  await fixture.getByRole("button", { name: "Remove" }).click();
  await shot(page, "3-confirm-removal", pastImports(page));
  await confirm.getByRole("button", { name: "Remove import" }).click();

  // Still listed, marked removed, with who and when; its counts stay.
  await expect(fixture).toContainText("Removed Oct 19, 7:03 AM by stefan@example.com");
  await expect(fixture.getByRole("button", { name: "Remove" })).toHaveCount(0);
  await expect(fixture).toContainText("7 rows read");
  await expect(pastImports(page).getByRole("listitem")).toHaveCount(2);
  expect(store.imports[0]).toMatchObject({
    removedBy: { email: "stefan@example.com" },
  });
  // The Unassigned count follows at once.
  await expect(unassignedCount(page)).toHaveText("0");
  await shot(page, "4-import-removed", pastImports(page));

  // Flying Cow keeps the call the other import also has; Anderson's are gone; Royal Bully keeps
  // the test call the webhook delivered.
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}`);
  await expect(page.locator("header")).toContainText("1 call, newest first");
  await expect(page.locator("tbody tr")).toContainText("+15550100301");
  await shot(page, "5-client-view-after-removal");
  await page.goto(`/clients/${CLIENT_IDS.anderson}`);
  await expect(page.locator("tbody tr")).toHaveCount(0);
  await page.goto(`/clients/${CLIENT_IDS.royalBully}`);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("+15550100148");
  await page.goto("/unassigned");
  await expect(page.locator("tbody tr")).toHaveCount(0);
  await shot(page, "6-unassigned-after-removal");
});

test("an import removed elsewhere shows as removed, with no Remove button", async ({ page }) => {
  await signedInWith(page, [], {
    callsling_imports: [storedImport("earlier", "2026-10-19T13:00:00Z")],
  });
  await page.goto("/callsling");

  const item = pastImport(page, "earlier.csv");
  await expect(item).toContainText("Removed Oct 19, 8:00 AM by stefan@example.com");
  await expect(item.getByRole("button", { name: "Remove" })).toHaveCount(0);
});

test("a removal the function refuses is shown on the page, and the import stays", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], {
    callsling_imports: [storedImport("live")],
  });
  backend.functions["callsling-import"] = async () =>
    new Response(JSON.stringify({ error: "Sign in first" }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  await page.goto("/callsling");

  const item = pastImport(page, "live.csv");
  await item.getByRole("button", { name: "Remove" }).click();
  await item.getByRole("button", { name: "Remove import" }).click();

  await expect(item.getByRole("alert")).toContainText("Sign in first");
  await expect(item).not.toContainText("Removed");
});
