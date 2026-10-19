// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  type ImportSummary,
  handleCallSlingImport,
} from "../../supabase/functions/_shared/callsling-import";
import {
  CALL_REPORTS_HEADER,
  FIXTURE_ROWS,
  callReportsCsv,
  callRow,
  memoryImportStore,
} from "./fixtures/call-reports";
import { callPayload } from "./fixtures/deliveries";

type Store = ReturnType<typeof memoryImportStore>;

function upload(
  store: Store,
  csv: string,
  { fileName = "call-reports.csv", token = "good-token" as string | null } = {},
) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers["authorization"] = `Bearer ${token}`;
  return handleCallSlingImport(
    new Request("https://example.test/functions/v1/callsling-import", {
      method: "POST",
      headers,
      body: JSON.stringify({ fileName, csv }),
    }),
    store.deps,
  );
}

async function summaryOf(response: Response): Promise<ImportSummary> {
  expect(response.status).toBe(200);
  return ((await response.json()) as { summary: ImportSummary }).summary;
}

// The counts per company, without the order they come in.
function counts(summary: ImportSummary) {
  return Object.fromEntries(
    summary.companies.map(({ company, added, updated, alreadyHere, unreadable }) => [
      company,
      { added, updated, alreadyHere, unreadable },
    ]),
  );
}

describe("CallSling Call Reports import", () => {
  it("imports every call of a fresh export as added, per company", async () => {
    const store = memoryImportStore();

    const summary = await summaryOf(await upload(store, callReportsCsv(FIXTURE_ROWS)));

    expect(summary.rowsRead).toBe(5);
    expect(counts(summary)).toEqual({
      "Flying Cow Roofing": { added: 2, updated: 0, alreadyHere: 0, unreadable: 0 },
      "Anderson Plumbing": { added: 2, updated: 0, alreadyHere: 0, unreadable: 0 },
      "RoyalBully Agency": { added: 1, updated: 0, alreadyHere: 0, unreadable: 0 },
    });
    expect(summary.unreadable).toEqual([]);
    expect(store.imports).toHaveLength(1);
    expect(store.imports[0]?.rows).toHaveLength(5);
  });

  it("adds nothing from the same file again, and still stores its rows under the new import", async () => {
    const store = memoryImportStore();
    const csv = callReportsCsv(FIXTURE_ROWS);
    await upload(store, csv);

    const summary = await summaryOf(await upload(store, csv));

    expect(summary.rowsRead).toBe(5);
    expect(counts(summary)).toEqual({
      "Flying Cow Roofing": { added: 0, updated: 0, alreadyHere: 2, unreadable: 0 },
      "Anderson Plumbing": { added: 0, updated: 0, alreadyHere: 2, unreadable: 0 },
      "RoyalBully Agency": { added: 0, updated: 0, alreadyHere: 1, unreadable: 0 },
    });
    expect(store.imports).toHaveLength(2);
    expect(store.imports[1]?.rows.map((row) => row.callId)).toEqual([
      "90000101",
      "90000102",
      "90000103",
      "90000104",
      "90000105",
    ]);
  });

  it("adds only the calls an overlapping export doesn't share with an earlier one", async () => {
    const store = memoryImportStore();
    await upload(store, callReportsCsv([callRow(1), callRow(2), callRow(3)]));

    const summary = await summaryOf(
      await upload(store, callReportsCsv([callRow(2), callRow(3), callRow(4), callRow(5)])),
    );

    expect(counts(summary)).toEqual({
      "Flying Cow Roofing": { added: 2, updated: 0, alreadyHere: 2, unreadable: 0 },
    });
  });

  it("counts a call whose Tag or Note changed since its newest imported version as updated", async () => {
    const store = memoryImportStore();
    await upload(store, callReportsCsv([callRow(1), callRow(2), callRow(3)]));
    await upload(store, callReportsCsv([callRow(1, { Tag: "Existing customer" })]));

    const summary = await summaryOf(
      await upload(
        store,
        callReportsCsv([
          // The same as the second upload, its newest version, though the first had "All".
          callRow(1, { Tag: "Existing customer" }),
          callRow(2, { Notes: "Wants a roof inspection" }),
          callRow(3),
        ]),
      ),
    );

    expect(counts(summary)).toEqual({
      "Flying Cow Roofing": { added: 0, updated: 1, alreadyHere: 2, unreadable: 0 },
    });
  });

  it("counts a call whose only webhook delivery the views can't read as a call as added", async () => {
    // The views list these deliveries as unread, so the imported rows show as new Messages.
    const store = memoryImportStore({
      webhookPayloads: [
        callPayload({ call_id: 7, company: null }),
        callPayload({ call_id: 8, campaign: { campaign_name: "WB Roofing" } }),
        { event: "user.call", call: "7" },
      ],
    });

    const summary = await summaryOf(await upload(store, callReportsCsv([callRow(7), callRow(8)])));

    expect(counts(summary)).toEqual({
      "Flying Cow Roofing": { added: 2, updated: 0, alreadyHere: 0, unreadable: 0 },
    });
  });

  it("counts a call known only from a webhook delivery as already here", async () => {
    const store = memoryImportStore({ webhookPayloads: [callPayload({ call_id: 7 })] });

    const summary = await summaryOf(await upload(store, callReportsCsv([callRow(7), callRow(8)])));

    expect(counts(summary)).toEqual({
      "Flying Cow Roofing": { added: 1, updated: 0, alreadyHere: 1, unreadable: 0 },
    });
    expect(store.imports[0]?.rows).toHaveLength(2);
  });

  it("reports a row without a recording link, or with a bad date, by line and reason, and stores the rest", async () => {
    const store = memoryImportStore();
    const csv = callReportsCsv([
      callRow(1),
      callRow(2, { Recording: "" }),
      // A Note over two lines, so the rows after it start a line later.
      callRow(3, { Notes: "Called twice\nleft a voicemail" }),
      callRow(4, { Company: "Anderson Plumbing", "Date & Time": "31-Feb-2026 10:00" }),
      callRow(5, { "Date & Time": "yesterday" }),
      callRow(6),
    ]);

    const summary = await summaryOf(await upload(store, csv));

    expect(summary.rowsRead).toBe(6);
    expect(counts(summary)).toEqual({
      "Flying Cow Roofing": { added: 3, updated: 0, alreadyHere: 0, unreadable: 2 },
      "Anderson Plumbing": { added: 0, updated: 0, alreadyHere: 0, unreadable: 1 },
    });
    expect(summary.unreadable).toEqual([
      { line: 3, company: "Flying Cow Roofing", reason: "No recording link, so no call ID" },
      {
        line: 6,
        company: "Anderson Plumbing",
        reason: 'Date & Time "31-Feb-2026 10:00" isn\'t a date',
      },
      { line: 7, company: "Flying Cow Roofing", reason: 'Date & Time "yesterday" isn\'t a date' },
    ]);
    expect(store.imports[0]?.rows.map((row) => [row.line, row.callId])).toEqual([
      [2, "1"],
      [4, "3"],
      [8, "6"],
    ]);
    expect(store.imports[0]?.rows[1]?.row["Notes"]).toBe("Called twice\nleft a voicemail");
  });

  it.each([
    ["another report's header", callReportsCsv([callRow(1)], ["Company", "Date", "Caller"])],
    ["a column missing", callReportsCsv([callRow(1)], CALL_REPORTS_HEADER.slice(0, 10))],
    [
      "the columns in another order",
      callReportsCsv([callRow(1)], [...CALL_REPORTS_HEADER].reverse()),
    ],
    ["no file at all", ""],
    ["a header and no rows", callReportsCsv([])],
  ])("refuses a file with %s with a plain message, and stores nothing", async (_, csv) => {
    const store = memoryImportStore();

    const response = await upload(store, csv);

    expect(response.status).toBe(400);
    const { error } = (await response.json()) as { error: string };
    expect(error).toMatch(/Call Reports/);
    expect(store.imports).toEqual([]);
  });

  // A Note whose closing quote is missing, on the file's line `line`.
  const unclosedNote = (rows: number, line: number) => {
    const lines = callReportsCsv(Array.from({ length: rows }, (_, i) => callRow(i + 1))).split(
      "\n",
    );
    lines[line - 1] = lines[line - 1]!.replace(/,""$/, ',"Called back, wants a quote');
    return lines.join("\n");
  };

  it.each([
    ["before more rows", unclosedNote(3, 3), 3],
    ["at the end of the file", unclosedNote(3, 4), 4],
  ])(
    "refuses a file with a quoted field left open %s, naming the line it opens on, and stores nothing",
    async (_, csv, line) => {
      const store = memoryImportStore();

      const response = await upload(store, csv);

      expect(response.status).toBe(400);
      const { error } = (await response.json()) as { error: string };
      expect(error).toMatch(new RegExp(`\\bline ${line}\\b`, "i"));
      expect(error).toMatch(/Nothing was imported/);
      expect(store.imports).toEqual([]);
    },
  );

  it.each([
    ["no sign-in", null],
    ["a token that isn't a signed-in user's", "the-public-key"],
  ])("refuses a request with %s, and stores nothing", async (_, token) => {
    const store = memoryImportStore();

    const response = await upload(store, callReportsCsv(FIXTURE_ROWS), { token });

    expect(response.status).toBe(401);
    expect(store.imports).toEqual([]);
  });

  it("reads US Eastern times as the right UTC instant on both sides of a daylight-saving change", async () => {
    const store = memoryImportStore();
    const times = [
      // The webhook's test call of 2026-10-17 came at 16:31 UTC and shows as 12:31 in the export.
      ["17-Oct-2026 12:31", "2026-10-17T16:31:00.000Z"],
      ["15-Jan-2026 09:42", "2026-01-15T14:42:00.000Z"],
      // Clocks went forward at 02:00 on 8 Mar 2026.
      ["08-Mar-2026 01:59", "2026-03-08T06:59:00.000Z"],
      ["08-Mar-2026 03:00", "2026-03-08T07:00:00.000Z"],
      // And back at 02:00 on 1 Nov 2026; 01:00 to 01:59 happens twice and reads as the first.
      ["01-Nov-2026 00:59", "2026-11-01T04:59:00.000Z"],
      ["01-Nov-2026 01:30", "2026-11-01T05:30:00.000Z"],
      ["01-Nov-2026 02:00", "2026-11-01T07:00:00.000Z"],
      ["02-Nov-2025 09:15", "2025-11-02T14:15:00.000Z"],
    ];

    await upload(
      store,
      callReportsCsv(times.map(([text], i) => callRow(i + 1, { "Date & Time": text! }))),
    );

    expect(store.imports[0]?.rows.map((row) => row.calledAt)).toEqual(times.map(([, utc]) => utc));
  });

  it("reports a time that never happened in US Eastern, in the hour skipped when clocks go forward, as unreadable", async () => {
    const store = memoryImportStore();

    const summary = await summaryOf(
      await upload(
        store,
        callReportsCsv([
          callRow(1, { "Date & Time": "08-Mar-2026 02:30" }),
          callRow(2, { "Date & Time": "08-Mar-2026 03:30" }),
        ]),
      ),
    );

    expect(summary.unreadable).toEqual([
      {
        line: 2,
        company: "Flying Cow Roofing",
        reason:
          'Date & Time "08-Mar-2026 02:30" never happened in US Eastern: clocks went from 2:00 to 3:00 that night',
      },
    ]);
    expect(store.imports[0]?.rows.map((row) => [row.callId, row.calledAt])).toEqual([
      ["2", "2026-03-08T07:30:00.000Z"],
    ]);
  });

  it("reads the call ID from the recording link, and only from CallSling's", async () => {
    const store = memoryImportStore();

    const summary = await summaryOf(
      await upload(
        store,
        callReportsCsv([
          callRow(1, { Recording: "https://callsling.com/recording-90000777" }),
          callRow(2, { Recording: "https://example.com/recording-90000778" }),
          callRow(3, { Recording: "https://callsling.com/recordings" }),
        ]),
      ),
    );

    expect(store.imports[0]?.rows.map((row) => row.callId)).toEqual(["90000777"]);
    expect(summary.unreadable.map((row) => [row.line, row.reason])).toEqual([
      [3, "No recording link, so no call ID"],
      [4, "No recording link, so no call ID"],
    ]);
  });

  it("names a campaign the companies table doesn't have by itself, and reads a short row as unreadable", async () => {
    const store = memoryImportStore();
    const csv =
      callReportsCsv([callRow(1, { Company: "Fresh Paint Spring" })]) +
      '"WB Roofing","Google Organic","17-Oct-2026 12:31"\n';

    const summary = await summaryOf(await upload(store, csv));

    expect(summary.rowsRead).toBe(2);
    expect(counts(summary)).toEqual({
      "Fresh Paint Spring": { added: 1, updated: 0, alreadyHere: 0, unreadable: 0 },
      "Flying Cow Roofing": { added: 0, updated: 0, alreadyHere: 0, unreadable: 1 },
    });
    expect(summary.unreadable).toEqual([
      { line: 3, company: "Flying Cow Roofing", reason: "Has 3 columns, not 11" },
    ]);
  });

  it("counts a call under its campaign name when two campaigns share that name", async () => {
    const store = memoryImportStore({
      companies: [
        { campaignName: "Main", companyName: "Flying Cow Roofing" },
        { campaignName: "Main", companyName: "Art Electric & HVAC" },
      ],
    });

    const summary = await summaryOf(
      await upload(store, callReportsCsv([callRow(1, { Company: "Main" })])),
    );

    expect(counts(summary)).toEqual({
      Main: { added: 1, updated: 0, alreadyHere: 0, unreadable: 0 },
    });
  });

  it("records who uploaded which file, and the file exactly as uploaded", async () => {
    const store = memoryImportStore();
    const csv = callReportsCsv(FIXTURE_ROWS).replace(/\n/g, "\r\n");

    await upload(store, csv, { fileName: "call-reports-10-18-2026.csv" });

    expect(store.imports[0]).toMatchObject({
      uploadedBy: { id: "u-1", email: "stefan@example.com" },
      fileName: "call-reports-10-18-2026.csv",
      fileText: csv,
    });
    expect(store.imports[0]?.rows[3]?.row).toEqual({
      Company: "Anderson Plumbing",
      Source: "Google Organic",
      "Date & Time": "17-Oct-2026 12:31",
      "Caller Number": "(555) 010-0304",
      "Tracking Number": "(555) 010-0801",
      Location: "DALLAS, TX",
      "Call Status": "completed",
      Duration: "95",
      Tag: "All",
      Recording: "https://callsling.com/recording-90000104",
      Notes: 'Asked for a "quote", call back',
    });
  });
});

function remove(store: Store, importId: string, { token = "good-token" as string | null } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers["authorization"] = `Bearer ${token}`;
  return handleCallSlingImport(
    new Request("https://example.test/functions/v1/callsling-import", {
      method: "POST",
      headers,
      body: JSON.stringify({ remove: importId }),
    }),
    store.deps,
  );
}

describe("Removing a CallSling Call Reports import", () => {
  it("marks the import removed, with who removed it and when, and keeps its record", async () => {
    const store = memoryImportStore({
      tokens: {
        "good-token": { id: "u-1", email: "stefan@example.com" },
        "other-token": { id: "u-2", email: "michael@example.com" },
      },
    });
    await upload(store, callReportsCsv(FIXTURE_ROWS));
    const importId = store.imports[0]!.id;

    const response = await remove(store, importId, { token: "other-token" });

    expect(response.status).toBe(200);
    const { removed } = (await response.json()) as {
      removed: { importId: string; removedAt: string; removedBy: { email: string | null } };
    };
    expect(removed.importId).toBe(importId);
    expect(removed.removedBy.email).toBe("michael@example.com");
    expect(store.imports).toHaveLength(1);
    expect(store.imports[0]).toMatchObject({
      removedBy: { id: "u-2", email: "michael@example.com" },
      removedAt: removed.removedAt,
    });
    expect(store.imports[0]?.rows).toHaveLength(5);
  });

  it("keeps the first removal's who and when, and says so, when an import is removed twice", async () => {
    const store = memoryImportStore({
      tokens: {
        "good-token": { id: "u-1", email: "stefan@example.com" },
        "other-token": { id: "u-2", email: "michael@example.com" },
      },
    });
    await upload(store, callReportsCsv(FIXTURE_ROWS));
    const importId = store.imports[0]!.id;
    await remove(store, importId);
    const first = { ...store.imports[0] };

    const response = await remove(store, importId, { token: "other-token" });

    expect(response.status).toBe(409);
    const { error } = (await response.json()) as { error: string };
    expect(error).toMatch(/already removed .*by stefan@example\.com/);
    expect(store.imports[0]).toMatchObject({
      removedAt: first.removedAt,
      removedBy: { id: "u-1", email: "stefan@example.com" },
    });
  });

  it("answers 404 for an import that doesn't exist", async () => {
    const store = memoryImportStore();

    const response = await remove(store, "no-such-import");

    expect(response.status).toBe(404);
  });

  it.each([
    ["no sign-in", null],
    ["a token that isn't a signed-in user's", "the-public-key"],
  ])("refuses a removal with %s, and removes nothing", async (_, token) => {
    const store = memoryImportStore();
    await upload(store, callReportsCsv(FIXTURE_ROWS));

    const response = await remove(store, store.imports[0]!.id, { token });

    expect(response.status).toBe(401);
    expect(store.imports[0]?.removedAt).toBeNull();
  });

  it("stops counting a removed import's rows at once, while another live import's still count", async () => {
    const store = memoryImportStore();
    await upload(store, callReportsCsv([callRow(1), callRow(2)]));
    await upload(store, callReportsCsv([callRow(2), callRow(3)]));
    await remove(store, store.imports[0]!.id);

    const summary = await summaryOf(
      await upload(store, callReportsCsv([callRow(1), callRow(2), callRow(3)])),
    );

    expect(counts(summary)).toEqual({
      "Flying Cow Roofing": { added: 1, updated: 0, alreadyHere: 2, unreadable: 0 },
    });
  });
});
