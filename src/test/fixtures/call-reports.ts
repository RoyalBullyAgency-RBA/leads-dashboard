// Made-up CallSling Call Reports exports, in the real file's shape (research
// callsling-2026-10-19.md): the real 11-column header, every field quoted, LF line endings. The
// numbers are 555-01xx and the call IDs are invented; no row is real data. Also an in-memory store
// for the import handler, shared by the unit tests and the browser tests.
import type {
  ImportDeps,
  ImportedVersion,
  ImportUser,
  NewImport,
} from "../../../supabase/functions/_shared/callsling-import";
import type { CallSlingImport, CallSlingImportRow } from "@/lib/callsling";

export const CALL_REPORTS_HEADER = [
  "Company",
  "Source",
  "Date & Time",
  "Caller Number",
  "Tracking Number",
  "Location",
  "Call Status",
  "Duration",
  "Tag",
  "Recording",
  "Notes",
] as const;

export type CallReportsRow = Record<(typeof CALL_REPORTS_HEADER)[number], string>;

// Call `id`, on WB Roofing's campaign unless `overrides` says otherwise.
export function callRow(id: number, overrides: Partial<CallReportsRow> = {}): CallReportsRow {
  const n = String(id % 100).padStart(2, "0");
  return {
    Company: "WB Roofing",
    Source: "Google Organic",
    "Date & Time": "17-Oct-2026 12:31",
    "Caller Number": `(555) 010-03${n}`,
    "Tracking Number": "(555) 010-0801",
    Location: "DALLAS, TX",
    "Call Status": "completed",
    Duration: "95",
    Tag: "All",
    Recording: `https://callsling.com/recording-${id}`,
    Notes: "",
    ...overrides,
  };
}

const quote = (value: string) => `"${value.replace(/"/g, '""')}"`;

export function callReportsCsv(
  rows: CallReportsRow[],
  header: readonly string[] = CALL_REPORTS_HEADER,
): string {
  const lines = [header, ...rows.map((row) => CALL_REPORTS_HEADER.map((column) => row[column]))];
  return lines.map((fields) => fields.map(quote).join(",")).join("\n") + "\n";
}

// Five calls across three companies' campaigns, the Playwright run's upload.
export const FIXTURE_ROWS: CallReportsRow[] = [
  callRow(90000101, { "Date & Time": "18-Oct-2026 11:37" }),
  callRow(90000102, { "Date & Time": "02-Nov-2025 09:15", Tag: "New Customer" }),
  callRow(90000103, {
    Company: "Anderson Plumbing",
    "Date & Time": "15-Mar-2026 08:05",
    "Call Status": "Missed",
    Duration: "",
  }),
  callRow(90000104, { Company: "Anderson Plumbing", Notes: 'Asked for a "quote", call back' }),
  callRow(90000105, { Company: "RoyalBully Agency", Location: "", "Call Status": "" }),
];

export type StoredImport = NewImport & {
  id: string;
  uploadedAt: string;
  // Null while the import is live.
  removedAt: string | null;
  removedBy: ImportUser | null;
};

// The two tables as plain arrays, behind the handler's dependencies. Users are signed in by
// token: `tokens` maps each accepted token to its user.
export function memoryImportStore({
  // The stored webhook deliveries' payloads.
  webhookPayloads = [] as unknown[],
  companies = [
    { campaignName: "WB Roofing", companyName: "Flying Cow Roofing" },
    { campaignName: "Anderson Plumbing", companyName: "Anderson Plumbing" },
    { campaignName: "RoyalBully Agency", companyName: "RoyalBully Agency" },
  ],
  tokens = { "good-token": { id: "u-1", email: "stefan@example.com" } } as Record<
    string,
    { id: string; email: string | null }
  >,
} = {}) {
  const imports: StoredImport[] = [];
  let clock = Date.parse("2026-10-19T12:00:00Z");
  const deps: ImportDeps = {
    signedInUser: async (token) => tokens[token] ?? null,
    companies: async () => companies,
    webhookPayloads: async () => webhookPayloads,
    importedVersions: async () =>
      imports
        .filter((upload) => !upload.removedAt)
        .flatMap((upload) =>
          upload.rows.map((row): ImportedVersion => ({
            callId: row.callId,
            line: row.line,
            row: row.row,
            uploadedAt: upload.uploadedAt,
          })),
        ),
    save: async (upload) => {
      const id = `import-${imports.length + 1}`;
      clock += 60_000;
      imports.push({
        ...upload,
        id,
        uploadedAt: new Date(clock).toISOString(),
        removedAt: null,
        removedBy: null,
      });
      return id;
    },
    remove: async (importId, by) => {
      const upload = imports.find((i) => i.id === importId);
      if (!upload) return null;
      if (upload.removedAt && upload.removedBy) {
        return { already: true, removedAt: upload.removedAt, removedBy: upload.removedBy };
      }
      clock += 60_000;
      upload.removedAt = new Date(clock).toISOString();
      upload.removedBy = by;
      return { already: false, removedAt: upload.removedAt, removedBy: by };
    },
  };
  return { imports, deps };
}

// An import and its rows as the read side gets them from the two tables, for the routing tests.
export function storedImport(
  id: string,
  uploadedAt: string,
  fileName = `${id}.csv`,
  removedAt: string | null = null,
): CallSlingImport {
  return {
    id,
    uploaded_at: uploadedAt,
    uploaded_by_email: "stefan@example.com",
    file_name: fileName,
    summary: { rowsRead: 0, companies: [], unreadable: [] },
    removed_at: removedAt,
    removed_by_email: removedAt ? "stefan@example.com" : null,
  };
}

// `calledAt` is the row's Date & Time as the import function stored it, in UTC.
export function storedRow(
  importId: string,
  line: number,
  row: CallReportsRow,
  calledAt = "2026-10-17T16:31:00Z",
): CallSlingImportRow {
  const callId = /recording-(\d+)$/.exec(row.Recording)?.[1] ?? "";
  return { import_id: importId, line, call_id: callId, called_at: calledAt, row };
}
