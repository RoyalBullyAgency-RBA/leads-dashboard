// #42: a Call Reports export uploaded on the CallSling page, and what the import did. The upload
// goes to the real import handler over an in-memory store, so the counts are the handler's own.
// Made-up fixture data only (src/test/fixtures/call-reports.ts).
import { expect, test, type Page } from "@playwright/test";
import { handleCallSlingImport } from "../supabase/functions/_shared/callsling-import";
import {
  FIXTURE_ROWS,
  callReportsCsv,
  callRow,
  memoryImportStore,
} from "../src/test/fixtures/call-reports";
import { signedInWith } from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(42);

async function withImport(page: Page) {
  const backend = await signedInWith(page, []);
  // The fake session's token is "fake".
  const store = memoryImportStore({
    tokens: { fake: { id: "00000000-0000-4000-8000-000000000001", email: "stefan@example.com" } },
  });
  backend.functions["callsling-import"] = (request) => handleCallSlingImport(request, store.deps);
  return store;
}

const section = (page: Page) => page.getByRole("region", { name: "Import a Call Reports export" });
const picker = (page: Page) => page.getByLabel("Choose a Call Reports CSV");
const file = (name: string, csv: string) => ({
  name,
  mimeType: "text/csv",
  buffer: Buffer.from(csv, "utf8"),
});
const countsRow = (page: Page, company: string) =>
  page
    .getByRole("table", { name: "Import counts by company" })
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: company, exact: true }) });

test("uploading a Call Reports export shows what it did per company", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  const store = await withImport(page);
  await page.goto("/callsling");

  await expect(section(page)).toContainText("Temporary");
  await expect(section(page)).toContainText("All Campaigns");
  await expect(section(page)).toContainText("Check All");
  await shot(page, "1-import-section", section(page));

  await picker(page).setInputFiles(file("call-reports-fixture.csv", callReportsCsv(FIXTURE_ROWS)));

  const result = page.getByRole("region", { name: "Import result" });
  await expect(result).toContainText("call-reports-fixture.csv: imported.");
  await expect(result).toContainText("5 rows read");
  await expect(countsRow(page, "Flying Cow Roofing")).toHaveText(/2\s*0\s*0\s*0$/);
  await expect(countsRow(page, "Anderson Plumbing")).toHaveText(/2\s*0\s*0\s*0$/);
  await expect(countsRow(page, "RoyalBully Agency")).toHaveText(/1\s*0\s*0\s*0$/);
  await expect(page.getByRole("table", { name: "Import counts by company" })).toContainText(
    /Total\s*5\s*0\s*0\s*0/,
  );
  expect(store.imports).toHaveLength(1);
  expect(store.imports[0]?.uploadedBy.email).toBe("stefan@example.com");
  await shot(page, "2-summary", section(page));

  // The same file again adds nothing.
  await picker(page).setInputFiles(file("call-reports-fixture.csv", callReportsCsv(FIXTURE_ROWS)));
  await expect(page.getByRole("table", { name: "Import counts by company" })).toContainText(
    /Total\s*0\s*0\s*5\s*0/,
  );
  expect(store.imports).toHaveLength(2);
  await shot(page, "3-same-file-again", section(page));
});

test("unreadable rows are listed with their line and reason, and the rest imported", async ({
  page,
}) => {
  await withImport(page);
  await page.goto("/callsling");

  await picker(page).setInputFiles(
    file(
      "call-reports-odd-rows.csv",
      callReportsCsv([
        callRow(90000201),
        callRow(90000202, { Recording: "" }),
        callRow(90000203, { Company: "Anderson Plumbing", "Date & Time": "31-Feb-2026 10:00" }),
      ]),
    ),
  );

  await expect(page.getByRole("region", { name: "Import result" })).toContainText("3 rows read");
  await expect(countsRow(page, "Flying Cow Roofing")).toHaveText(/1\s*0\s*0\s*1$/);
  const unreadable = page.getByRole("list", { name: "Unreadable rows" }).getByRole("listitem");
  await expect(unreadable).toHaveText([
    /Line 3 · Flying Cow Roofing: No recording link, so no call ID/,
    /Line 4 · Anderson Plumbing: Date & Time "31-Feb-2026 10:00" isn't a date/,
  ]);
  await shot(page, "4-unreadable-rows", section(page));
});

test("a file that isn't a Call Reports export is refused with a plain message", async ({
  page,
}) => {
  const store = await withImport(page);
  await page.goto("/callsling");

  await picker(page).setInputFiles(
    file("contacts.csv", '"Name","Phone"\n"Made-up Person","(555) 010-0399"\n'),
  );

  await expect(page.getByRole("alert")).toContainText(
    "contacts.csv: This isn't a CallSling Call Reports export",
  );
  await expect(page.getByRole("alert")).toContainText("Nothing was imported.");
  expect(store.imports).toEqual([]);
  await shot(page, "5-wrong-file", section(page));
});

// Review of #40: a quote left open would read the rest of the file into one field, so the whole
// file is refused; a time in the hour skipped in March is unreadable rather than guessed.
const reviewShot = screenshots("40-review");

test("a file with a quoted field left open is refused whole, naming the line it opens on", async ({
  page,
}) => {
  const store = await withImport(page);
  await page.goto("/callsling");
  const lines = callReportsCsv([callRow(90000301), callRow(90000302), callRow(90000303)]).split(
    "\n",
  );
  lines[2] = lines[2]!.replace(/,""$/, ',"Called back, wants a quote');

  await picker(page).setInputFiles(file("call-reports-broken.csv", lines.join("\n")));

  await expect(page.getByRole("alert")).toContainText(
    "call-reports-broken.csv: Line 3 opens a quoted field that is never closed properly",
  );
  await expect(page.getByRole("alert")).toContainText("Nothing was imported.");
  expect(store.imports).toEqual([]);
  await reviewShot(page, "2-unclosed-quote-refused", section(page));
});

test("a time that never happened in US Eastern is listed as unreadable", async ({ page }) => {
  await withImport(page);
  await page.goto("/callsling");

  await picker(page).setInputFiles(
    file(
      "call-reports-spring-forward.csv",
      callReportsCsv([
        callRow(90000311, { "Date & Time": "08-Mar-2026 01:59" }),
        callRow(90000312, { "Date & Time": "08-Mar-2026 02:30" }),
      ]),
    ),
  );

  const unreadable = page.getByRole("list", { name: "Unreadable rows" }).getByRole("listitem");
  await expect(unreadable).toHaveText([
    /Line 3 · Flying Cow Roofing: Date & Time "08-Mar-2026 02:30" never happened in US Eastern/,
  ]);
  await expect(countsRow(page, "Flying Cow Roofing")).toHaveText(/1\s*0\s*0\s*1$/);
  await reviewShot(page, "3-skipped-hour-unreadable", section(page));
});
