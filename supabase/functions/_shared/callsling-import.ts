// The temporary CallSling Call Reports import (#40, #42). A signed-in user uploads a Call Reports
// export (CSV); this checks it, reads every row and stores the import: who, when, the file name,
// the file exactly as uploaded, and each readable row with all its columns. It answers with what
// the import did per CallSling company. Every readable row is stored, even one identical to an
// earlier import's: duplicates are resolved when reading, so removing one import never takes a call
// away from another that also had it. The same function removes an import (#44), as a soft remove
// that keeps the record. Plain Web APIs only, so the edge function and the tests share
// it, as with the webhook handler.
import { readCallIdentity } from "./callsling-call.ts";

export type ImportUser = { id: string; email: string | null };

// A stored row of a live (not removed) import, as earlier uploads left it.
export type ImportedVersion = {
  callId: string;
  line: number;
  row: Record<string, string>;
  uploadedAt: string;
};

export type ImportRow = {
  // The file's line the row starts on; the header is line 1.
  line: number;
  callId: string;
  // An ISO instant in UTC.
  calledAt: string;
  // Every column, exactly as given.
  row: Record<string, string>;
};

export type CompanyCounts = {
  company: string;
  added: number;
  updated: number;
  alreadyHere: number;
  unreadable: number;
};

export type ImportSummary = {
  // Every row after the header, readable or not, to compare with the portal's "N calls".
  rowsRead: number;
  companies: CompanyCounts[];
  unreadable: { line: number; company: string; reason: string }[];
};

export type NewImport = {
  uploadedBy: ImportUser;
  fileName: string;
  fileText: string;
  summary: ImportSummary;
  rows: ImportRow[];
};

export type ImportDeps = {
  signedInUser: (token: string) => Promise<ImportUser | null>;
  // The companies table's campaign names, each with its company's name.
  companies: () => Promise<{ campaignName: string; companyName: string }[]>;
  importedVersions: () => Promise<ImportedVersion[]>;
  // The stored webhook deliveries' payloads; at least their `call`, which is all that is read.
  webhookPayloads: () => Promise<unknown[]>;
  // Stores the import and its rows together, and gives the import's ID.
  save: (upload: NewImport) => Promise<string>;
  // Marks a live import removed by `by`, now. Gives when and by whom it was removed: now, or, for
  // an import already removed, the first time. Null when there is no such import.
  remove: (importId: string, by: ImportUser) => Promise<Removal | null>;
};

export type Removal = {
  // Whether this request removed it, or an earlier one had.
  already: boolean;
  removedAt: string;
  removedBy: ImportUser;
};

// The export's header, in order (research callsling-2026-10-19.md).
export const CALL_REPORTS_COLUMNS = [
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

// Well above one export (the real one of 2026-10-19 is 260 KB), and below the edge function's
// own request limit.
const MAX_FILE_CHARS = 20_000_000;

export async function handleCallSlingImport(request: Request, deps: ImportDeps): Promise<Response> {
  if (request.method !== "POST") return refuse(405, "Only POST is accepted");

  // The gateway's JWT check also passes the project's public key, so the user is checked here.
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
  const user = token ? await deps.signedInUser(token) : null;
  if (!user) return refuse(401, "Sign in first");

  let sent: unknown;
  try {
    sent = await request.json();
  } catch {
    sent = null;
  }
  const removing = (sent as { remove?: unknown } | null)?.remove;
  if (removing !== undefined) return removeImport(removing, user, deps);

  const upload = readUpload(sent);
  if (typeof upload === "string") return refuse(400, upload);
  const { fileName, csv } = upload;

  const parsed = parseCsv(csv);
  if ("openQuoteLine" in parsed) {
    return refuse(
      400,
      `Line ${parsed.openQuoteLine} opens a quoted field that is never closed properly, so the ` +
        "file can't be read as a Call Reports export. Nothing was imported.",
    );
  }
  const [header, ...body] = parsed.records;
  if (!header || !sameColumns(header.fields)) {
    return refuse(
      400,
      "This isn't a CallSling Call Reports export: its first line should be the 11 Call Reports " +
        `columns (${CALL_REPORTS_COLUMNS.join(", ")}). Nothing was imported.`,
    );
  }
  if (body.length === 0) {
    return refuse(400, "This Call Reports export has no calls in it. Nothing was imported.");
  }

  const campaignNamed = campaignByName(await deps.companies(), (c) => c.campaignName);
  const newest = newestVersions(await deps.importedVersions());
  // Only the deliveries the views read as calls: one they list as unread doesn't make its call
  // already here, since the imported row is what shows it.
  const fromWebhook = new Set(
    (await deps.webhookPayloads()).flatMap((payload) => {
      const call = readCallIdentity(payload);
      return "callId" in call ? [call.callId] : [];
    }),
  );

  // A campaign the companies table doesn't have, or a name two of its campaigns share, is counted
  // under its own name, as the views show it in Unassigned.
  const perCompany = new Map<string, CompanyCounts>();
  const countsFor = (campaign: string) => {
    const company = campaignNamed(campaign)?.companyName ?? campaign;
    let counts = perCompany.get(company);
    if (!counts) {
      counts = { company, added: 0, updated: 0, alreadyHere: 0, unreadable: 0 };
      perCompany.set(company, counts);
    }
    return counts;
  };

  const rows: ImportRow[] = [];
  const unreadable: ImportSummary["unreadable"] = [];
  for (const { line, fields } of body) {
    const row = Object.fromEntries(
      CALL_REPORTS_COLUMNS.map((column, i) => [column, fields[i] ?? ""]),
    );
    const counts = countsFor(row["Company"] ?? "");
    const read = readRow(fields.length, row);
    if (typeof read === "string") {
      counts.unreadable++;
      unreadable.push({ line, company: counts.company, reason: read });
      continue;
    }
    const { callId, calledAt } = read;
    const known = newest.get(callId);
    if (known) counts[sameRow(known, row) ? "alreadyHere" : "updated"]++;
    else if (fromWebhook.has(callId)) counts.alreadyHere++;
    else counts.added++;
    // A call the file lists twice is compared with its earlier row the second time.
    newest.set(callId, row);
    rows.push({ line, callId, calledAt, row });
  }

  const summary: ImportSummary = {
    rowsRead: body.length,
    companies: [...perCompany.values()],
    unreadable,
  };
  const importId = await deps.save({ uploadedBy: user, fileName, fileText: csv, summary, rows });
  return json(200, { importId, summary });
}

// Removal (#44) is a soft remove: the import stays, marked with who removed it and when, and its
// rows stop counting at once, here and in the views.
async function removeImport(importId: unknown, user: ImportUser, deps: ImportDeps) {
  if (typeof importId !== "string" || !importId) {
    return refuse(400, "Say which import to remove: { remove: <import ID> }.");
  }
  const removal = await deps.remove(importId, user);
  if (!removal) return refuse(404, "There's no such import. Nothing was removed.");
  const { already, removedAt, removedBy } = removal;
  if (already) {
    return refuse(
      409,
      `This import was already removed ${removedAt} by ${removedBy.email ?? removedBy.id}.`,
    );
  }
  return json(200, { removed: { importId, removedAt, removedBy } });
}

function readUpload(body: unknown): { fileName: string; csv: string } | string {
  const shape = "Send the file as JSON: { fileName, csv }.";
  const { fileName, csv } = (body ?? {}) as { fileName?: unknown; csv?: unknown };
  if (typeof csv !== "string") return shape;
  if (csv.length > MAX_FILE_CHARS) return "This file is too large for a Call Reports export.";
  return { fileName: typeof fileName === "string" && fileName ? fileName : "(no name)", csv };
}

// The row's call ID and instant, or why it can't be read.
function readRow(
  width: number,
  row: Record<string, string>,
): { callId: string; calledAt: string } | string {
  if (width !== CALL_REPORTS_COLUMNS.length) {
    return `Has ${width} columns, not ${CALL_REPORTS_COLUMNS.length}`;
  }
  const callId = callIdOf(row["Recording"] ?? "");
  if (!callId) return "No recording link, so no call ID";
  const calledAt = easternToUtc(row["Date & Time"] ?? "");
  if ("reason" in calledAt) return calledAt.reason;
  return { callId, calledAt: calledAt.instant };
}

function sameColumns(fields: string[]): boolean {
  return (
    fields.length === CALL_REPORTS_COLUMNS.length &&
    CALL_REPORTS_COLUMNS.every((column, i) => fields[i] === column)
  );
}

// When a version of a call came: a webhook delivery's arrival (line 0), or its import's upload and
// the row's line in that file.
export type VersionStamp = { stamp: string; line: number };

// The newest-version rule, here and in the views (src/lib/messages.ts): the latest stamp, and
// within one upload the later row. For sorting newest first.
export function newestFirst(a: VersionStamp, b: VersionStamp): number {
  return newerFirst(a.stamp, b.stamp) || b.line - a.line;
}

// Postgres keeps microseconds that a Date drops, so equal milliseconds fall back to the text,
// which sorts the same way for one timezone.
export function newerFirst(a: string, b: string): number {
  const byTime = (Date.parse(b) || 0) - (Date.parse(a) || 0);
  return byTime !== 0 ? byTime : b.localeCompare(a);
}

// Each call's newest imported row.
function newestVersions(versions: ImportedVersion[]): Map<string, Record<string, string>> {
  const newest = new Map<string, VersionStamp & { row: Record<string, string> }>();
  for (const { callId, uploadedAt, line, row } of versions) {
    const version = { stamp: uploadedAt, line, row };
    const held = newest.get(callId);
    if (!held || newestFirst(version, held) < 0) newest.set(callId, version);
  }
  return new Map([...newest].map(([callId, version]) => [callId, version.row]));
}

function sameRow(a: Record<string, string>, b: Record<string, string>): boolean {
  return CALL_REPORTS_COLUMNS.every((column) => (a[column] ?? "") === (b[column] ?? ""));
}

// Finds a campaign by the name a Call Reports row gives in its "Company" column. A name that two
// campaigns share finds neither, so a call under it is never put with a guessed Client.
export function campaignByName<T>(
  campaigns: T[],
  nameOf: (campaign: T) => string,
): (name: string) => T | undefined {
  const byName = new Map<string, T | null>();
  for (const campaign of campaigns) {
    const name = nameOf(campaign).trim();
    byName.set(name, byName.has(name) ? null : campaign);
  }
  return (name) => byName.get(name.trim()) ?? undefined;
}

// CallSling's call ID, from the recording link `https://callsling.com/recording-<call_id>`.
export function callIdOf(recording: string): string | null {
  return /^https?:\/\/(?:www\.)?callsling\.com\/recording-(\d+)\/?$/i.exec(recording.trim())?.[1] ?? null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// `DD-Mon-YYYY HH:MM` in US Eastern, as an ISO instant in UTC, or why it isn't one.
function easternToUtc(text: string): { instant: string } | { reason: string } {
  const notADate = { reason: `Date & Time "${text}" isn't a date` };
  const match = /^(\d{1,2})-([A-Za-z]{3})-(\d{4}) (\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!match) return notADate;
  const [, dd, mon, yyyy, hh, mm] = match;
  const month = MONTHS.findIndex((m) => m.toLowerCase() === mon!.toLowerCase());
  const [day, year, hour, minute] = [Number(dd), Number(yyyy), Number(hh), Number(mm)];
  const wall = Date.UTC(year, month, day, hour, minute);
  const check = new Date(wall);
  if (month < 0 || hour > 23 || minute > 59 || check.getUTCDate() !== day) return notADate;
  // Eastern is UTC-5 or UTC-4. Try the earlier instant first, so an hour that happens twice in
  // November reads as its first (daylight) occurrence.
  for (const offsetHours of [4, 5]) {
    const instant = wall + offsetHours * 3_600_000;
    if (easternWallClock(instant) === wall) return { instant: new Date(instant).toISOString() };
  }
  // The hour skipped in March, when clocks jump from 2:00 to 3:00: no instant had this time, so
  // none is guessed.
  return {
    reason: `Date & Time "${text}" never happened in US Eastern: clocks went from 2:00 to 3:00 that night`,
  };
}

const eastern = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hourCycle: "h23",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
});

// The Eastern wall-clock time of an instant, as if that wall clock were UTC.
function easternWallClock(instant: number): number {
  const part = (type: string) =>
    Number(eastern.formatToParts(instant).find((p) => p.type === type)?.value);
  return Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"));
}

// RFC 4180: quoted fields may hold commas, doubled quotes and line breaks. Each record keeps the
// line it starts on. A byte-order mark is skipped, and blank lines are not records. A quoted field
// must close, and its closing quote must end the field: otherwise the rest of the file would be
// read into it, so the whole file is refused with the line the field opens on.
function parseCsv(
  text: string,
): { records: { line: number; fields: string[] }[] } | { openQuoteLine: number } {
  const records: { line: number; fields: string[] }[] = [];
  let fields: string[] = [];
  let field = "";
  let quoted = false;
  let quoteLine = 0;
  let line = 1;
  let start = 1;
  let blank = true;
  const endRecord = () => {
    fields.push(field);
    if (!blank) records.push({ line: start, fields });
    fields = [];
    field = "";
    blank = true;
  };
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        const next = text[i + 1];
        if (next !== undefined && next !== "," && next !== "\n" && next !== "\r") {
          return { openQuoteLine: quoteLine };
        }
        quoted = false;
      } else {
        if (char === "\n") line++;
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      quoteLine = line;
      blank = false;
    } else if (char === ",") {
      fields.push(field);
      field = "";
      blank = false;
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      endRecord();
      line++;
      start = line;
    } else {
      field += char;
      blank = false;
    }
  }
  if (quoted) return { openQuoteLine: quoteLine };
  if (!blank || field) endRecord();
  return { records };
}

function refuse(status: number, error: string): Response {
  return json(status, { error });
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}
