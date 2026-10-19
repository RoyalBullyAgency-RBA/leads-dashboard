// #43: the calls of live Call Reports imports show as Messages wherever calls show, merged with the
// webhook's by call ID. The upload goes to the real import handler over an in-memory store, whose
// saves land in the fake tables the views read. Made-up fixture data only
// (src/test/fixtures/call-reports.ts).
import { expect, test, type Page } from "@playwright/test";
import { handleCallSlingImport } from "../supabase/functions/_shared/callsling-import";
import {
  FIXTURE_ROWS,
  callReportsCsv,
  callRow,
  memoryImportStore,
} from "../src/test/fixtures/call-reports";
import {
  CLIENT_IDS,
  fakeCall,
  fakeDelivery,
  signedInWith,
  type FakeBackend,
  type FakeImport,
  type FakeImportRow,
} from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(43);

// The outbound test call of 2026-10-17 as the webhook delivered it, with made-up numbers.
const testCall = fakeDelivery(
  "webhook-test-call",
  {
    ...fakeCall(43335931, ["RoyalBully Agency", 36147], ["RoyalBully Agency", 13074392], {
      direction: "Outbound",
      call_duration: null,
      caller_phone_number: "+15550100148",
      tracking_phone_number: "+15550100802",
      recording_url: "https://callsling.com/recording-43335931",
    }),
    timestamp: 1792254678,
  },
  "2026-10-17T16:31:19Z",
);

// The same call as a row of the export, on line 7 after the five fixture rows.
const testCallRow = callRow(43335931, {
  Company: "RoyalBully Agency",
  "Caller Number": "(555) 010-0148",
  "Tracking Number": "(555) 010-0802",
  "Call Status": "completed",
  Duration: "",
});

// Uploads go to the handler; what it saves is put in the fake tables, as the database would hold it.
function importsInto(backend: FakeBackend) {
  const store = memoryImportStore({
    webhookCallIds: ["43335931"],
    tokens: { fake: { id: "00000000-0000-4000-8000-000000000001", email: "stefan@example.com" } },
  });
  const save = store.deps.save;
  store.deps.save = async (upload) => {
    const id = await save(upload);
    const saved = store.imports.find((i) => i.id === id)!;
    backend.tables.callsling_imports.push({
      id,
      uploaded_at: saved.uploadedAt,
      file_name: upload.fileName,
      removed_at: null,
    });
    backend.tables.callsling_import_rows.push(
      ...upload.rows.map((row) => ({
        import_id: id,
        line: row.line,
        call_id: row.callId,
        called_at: row.calledAt,
        row: row.row,
      })),
    );
    return id;
  };
  backend.functions["callsling-import"] = (request) => handleCallSlingImport(request, store.deps);
}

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
  await shot(page, "2-call-details-origins");
  await shot(page, "3-call-details-webhook-version", origins.nth(1));
});

const anImport = (id: string, removedAt: string | null = null): FakeImport => ({
  id,
  uploaded_at: "2026-10-19T12:00:00Z",
  file_name: `${id}.csv`,
  removed_at: removedAt,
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
