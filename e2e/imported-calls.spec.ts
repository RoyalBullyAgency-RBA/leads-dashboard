// #43: the calls of live Call Reports imports show as Messages wherever calls show, merged with the
// webhook's by call ID. The upload goes to the real import handler over an in-memory store, whose
// saves land in the fake tables the views read. Made-up fixture data only
// (src/test/fixtures/call-reports.ts).
import { expect, test, type Page } from "@playwright/test";
import { FIXTURE_ROWS, callReportsCsv, callRow } from "../src/test/fixtures/call-reports";
import { CLIENT_IDS, signedInWith, type FakeImportRow } from "./fake-backend";
import { screenshots } from "./helpers";
import {
  importsInto,
  storedImport as anImport,
  testCallRow,
  webhookTestCall as testCall,
} from "./import-store";

const shot = screenshots(43);
const reviewShot = screenshots("40-review");

const navLink = (page: Page, name: string) =>
  page.locator("nav").getByRole("link", { name: new RegExp(`^${name}`) });

test("an uploaded export's calls show in each Client's view, and a call's details name its origins", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const backend = await signedInWith(page, [testCall]);
  importsInto(backend);

  await page.goto("/callsling");
  await page.getByLabel("Choose a Call Reports CSV").setInputFiles({
    name: "call-reports-fixture.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(callReportsCsv([...FIXTURE_ROWS, testCallRow]), "utf8"),
  });
  await expect(page.getByRole("region", { name: "Import result" })).toContainText("6 rows read");

  // Flying Cow Roofing gets WB Roofing's two calls, named by company, newest first, in Central.
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}`);
  await expect(page.locator("header")).toContainText("2 calls, newest first");
  await expect(page.locator("header")).toContainText("CallSling: Flying Cow Roofing");
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("+15550100301");
  await expect(rows.nth(0)).toContainText("Oct 18, 10:37 AM");
  await expect(rows.nth(0)).toContainText("1:35");
  await expect(rows.nth(1)).toContainText("+15550100302");
  // The tracking number is the Source; the CSV's Source column isn't used.
  const sources = page.getByRole("group", { name: "Sources" });
  await expect(sources).toContainText("+15550100801");
  await expect(sources).not.toContainText("Google Organic");
  await shot(page, "1-client-view-imported-calls");

  // The test call is one Message: the imported row is newest, the webhook's delivery is kept.
  await page.goto(`/clients/${CLIENT_IDS.royalBully}`);
  await expect(page.locator("header")).toContainText("2 calls, newest first");
  const call = page.locator("tbody tr").filter({ hasText: "+15550100148" });
  await expect(call).toHaveCount(1);
  // The CSV has no direction: the shown row keeps the webhook version's (review of #40).
  await expect(call).toContainText("Call · Outbound");
  await call.click();
  const details = page.locator("aside");
  const origins = details.getByRole("list", { name: "Came from" });
  await expect(origins.nth(0)).toHaveText(
    "From call-reports-fixture.csv, line 7, uploaded Oct 19, 7:01 AM",
  );
  await expect(details).toContainText("Sent earlier for this call");
  await expect(origins.nth(1)).toHaveText("From the webhook, received Oct 17, 11:31 AM");
  await expect(details).toContainText("Date & Time");
  await expect(details).toContainText("call.call_id");
  await expect(details.getByRole("link", { name: /Open recording/ })).toHaveAttribute(
    "href",
    "https://callsling.com/recording-43335931",
  );
  await expect(details).toContainText("Call · Outbound");
  await shot(page, "2-call-details-origins");
  await reviewShot(page, "4-imported-call-keeps-webhook-direction");
  await shot(page, "3-call-details-webhook-version", origins.nth(1));
});

const anImportRow = (
  importId: string,
  line: number,
  callId: number,
  company: string,
): FakeImportRow => ({
  import_id: importId,
  line,
  call_id: String(callId),
  called_at: "2026-10-17T16:31:00Z",
  row: callRow(callId, { Company: company }),
});

test("an imported call whose campaign isn't known waits in Unassigned, and counts there", async ({
  page,
}) => {
  await signedInWith(page, [], {
    callsling_imports: [anImport("live"), anImport("removed", "2026-10-19T13:00:00Z")],
    callsling_import_rows: [
      anImportRow("live", 2, 90000401, "Fresh Paint Spring"),
      anImportRow("removed", 2, 90000402, "Fresh Paint Spring"),
    ],
  });
  await page.goto("/unassigned");

  await expect(navLink(page, "Unassigned").locator("span").last()).toHaveText("1");
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("+15550100301");
  await expect(rows.first()).toContainText("Fresh Paint Spring");
  await shot(page, "4-unassigned-imported-call");
});

test("an imported call on a labelled number shows under that number's Source label", async ({
  page,
}) => {
  await signedInWith(page, [], {
    callsling_numbers: [
      { tracking_number_id: "70001", phone_number: "+15550100801", source: "Google Organic" },
    ],
    callsling_imports: [anImport("live")],
    callsling_import_rows: [anImportRow("live", 2, 90000501, "WB Roofing")],
  });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}`);

  const sources = page.getByRole("group", { name: "Sources" });
  await expect(sources.getByRole("button")).toHaveText(["All1", "Google Organic1"]);
  await expect(page.locator("tbody tr").first()).toContainText("Google Organic");
  await reviewShot(page, "5-imported-call-source-by-number");
});

test("every row of a large import is read, past the 1,000-row page", async ({ page }) => {
  const rows = Array.from({ length: 1005 }, (_, i) =>
    anImportRow("big", i + 2, 90010000 + i, "WB Roofing"),
  );
  await signedInWith(page, [], {
    callsling_imports: [anImport("big")],
    callsling_import_rows: rows,
  });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}`);

  await expect(page.locator("header")).toContainText("1005 calls, newest first");
});

test("an import past the first 1,000 in the history is read, and its calls show", async ({
  page,
}) => {
  // 1,000 removed imports, then the one live import, uploaded last.
  const removed = Array.from({ length: 1000 }, (_, i) => ({
    ...anImport(`removed-${String(i).padStart(4, "0")}`, "2026-10-19T13:00:00Z"),
    uploaded_at: new Date(Date.parse("2026-10-01T00:00:00Z") + i * 60_000).toISOString(),
  }));
  await signedInWith(page, [], {
    callsling_imports: [...removed, { ...anImport("live"), uploaded_at: "2026-10-19T12:00:00Z" }],
    callsling_import_rows: [anImportRow("live", 2, 90020001, "WB Roofing")],
  });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}`);

  await expect(page.locator("header")).toContainText("1 call, newest first");
  await expect(page.locator("tbody tr")).toHaveCount(1);
});
