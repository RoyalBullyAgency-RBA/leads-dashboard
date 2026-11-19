// A Client's Jobs (#226, spec #224 stories 6-10): each record its Jobs CRM gave us, kept as
// received with every earlier version (supabase/migrations/*_jobs.sql), read here into one shape
// whichever CRM it came from. Housecall Pro is the first reader. Plain code with no app imports
// but the phone reading Jobs and Leads are matched by, so the load script runs it under Node too
// (scripts/build-oak-point-jobs.mjs).
import { phoneMatchDigits } from "./phone-match.ts";

// The Jobs CRM's name, as a Client's `jobs_crm` holds it (#118).
export const HOUSECALL_PRO = "Housecall Pro";

// One version of a Job as the database keeps it.
export type StoredJob = {
  id: string;
  client_id: string;
  jobs_crm: string;
  crm_job_id: string;
  source: "API" | "file";
  source_name: string;
  read_at: string;
  stored_at: string;
  body: string;
  payload: unknown;
};

// A Job as the store function takes it (store_jobs).
export type JobToStore = Omit<StoredJob, "id" | "stored_at">;

export type JobPhone = {
  kind: "mobile" | "home" | "work";
  given: string;
  // The last ten digits, as a Job and a Lead are matched (src/lib/phone-match.ts); null when the
  // number has fewer than ten.
  tenDigits: string | null;
};

export type Job = {
  jobsCrm: string;
  crmJobId: string;
  crmCustomerId: string | null;
  customerName: string | null;
  phones: JobPhone[];
  email: string | null;
  // One line: street, second line, city, state and ZIP.
  address: string | null;
  createdAt: Date | null;
  // The Central day it was created, YYYY-MM-DD, as every day in the app is Central.
  createdDay: string | null;
  scheduledAt: Date | null;
  // The CRM's own word, as given.
  status: string | null;
  // Whole cents, so totals stay exact.
  amountCents: number | null;
  owedCents: number | null;
  readAt: Date;
  source: StoredJob["source"];
  sourceName: string;
};

// A Job by its newest version, with every version read, newest first.
export type ClientJob = { job: Job; reads: Job[] };

const CENTRAL_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" });
const DOLLARS = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function formatDollars(cents: number | null): string {
  return cents === null ? "" : DOLLARS.format(cents / 100);
}

export function readJob(stored: StoredJob): Job {
  const base: Job = {
    jobsCrm: stored.jobs_crm,
    crmJobId: stored.crm_job_id,
    crmCustomerId: null,
    customerName: null,
    phones: [],
    email: null,
    address: null,
    createdAt: null,
    createdDay: null,
    scheduledAt: null,
    status: null,
    amountCents: null,
    owedCents: null,
    readAt: new Date(stored.read_at),
    source: stored.source,
    sourceName: stored.source_name,
  };
  return stored.jobs_crm === HOUSECALL_PRO ? { ...base, ...housecallPro(stored.payload) } : base;
}

// Each Job by its newest version, the newest created first.
export function readJobs(stored: StoredJob[]): ClientJob[] {
  const byJob = new Map<string, StoredJob[]>();
  for (const row of stored) {
    const key = JSON.stringify([row.client_id, row.jobs_crm, row.crm_job_id]);
    byJob.set(key, [...(byJob.get(key) ?? []), row]);
  }
  // To the microsecond the database keeps, which a Date would cut to the millisecond (review 1 of
  // #242, F3).
  const newestFirst = (a: StoredJob, b: StoredJob) =>
    compare(exactInstant(b.read_at), exactInstant(a.read_at)) ||
    compare(exactInstant(b.stored_at), exactInstant(a.stored_at));
  return [...byJob.values()]
    .map((versions) => {
      const reads = versions.sort(newestFirst).map(readJob);
      return { job: reads[0]!, reads };
    })
    .sort(
      (a, b) =>
        (b.job.createdAt?.getTime() ?? -Infinity) - (a.job.createdAt?.getTime() ?? -Infinity) ||
        a.job.crmJobId.localeCompare(b.job.crmJobId),
    );
}

const compare = (a: bigint, b: bigint) => (a > b ? 1 : a < b ? -1 : 0);

const TIMESTAMP =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(?:(Z)|([+-])(\d{2})(?::?(\d{2}))?)$/i;

// A timestamp with its zone, as the database or a CRM writes it, as nanoseconds since 1970 UTC,
// with every digit given kept. Read from its digits, never through a Date, so two reads in the
// same millisecond still compare.
export function exactInstant(timestamp: string): bigint {
  const parts = TIMESTAMP.exec(timestamp);
  if (!parts) throw new Error(`Not a timestamp with its zone: ${timestamp}`);
  const [, y, mo, d, h, mi, sec, fraction = "", , sign, zoneHours = "0", zoneMinutes = "0"] = parts;
  const offsetMinutes = (sign === "-" ? -1 : 1) * (Number(zoneHours) * 60 + Number(zoneMinutes));
  const seconds =
    daysSince1970(Number(y), Number(mo), Number(d)) * 86400 +
    Number(h) * 3600 +
    Number(mi) * 60 +
    Number(sec) -
    offsetMinutes * 60;
  return BigInt(seconds) * 1_000_000_000n + BigInt(fraction.padEnd(9, "0"));
}

// Days from 1970-01-01 to a day of the Gregorian calendar (Howard Hinnant's days_from_civil).
function daysSince1970(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const dayOfEra =
    yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}

// A Housecall Pro API job: `customer` holds the name, numbers and email, amounts are cents.
function housecallPro(payload: unknown): Partial<Job> {
  const job = record(payload);
  const customer = record(job["customer"]);
  const createdAt = date(job["created_at"]);
  const phones: JobPhone[] = [];
  for (const kind of ["mobile", "home", "work"] as const) {
    const given = text(customer[`${kind}_number`]);
    if (given) phones.push({ kind, given, tenDigits: phoneMatchDigits(given) });
  }
  const name = [text(customer["first_name"]), text(customer["last_name"])].filter(Boolean);
  return {
    crmCustomerId: text(customer["id"]),
    customerName: name.length ? name.join(" ") : text(customer["company"]),
    phones,
    email: text(customer["email"]),
    address: addressLine(record(job["address"])),
    createdAt,
    createdDay: createdAt && CENTRAL_DAY.format(createdAt),
    scheduledAt: date(record(job["schedule"])["scheduled_start"]),
    status: text(job["work_status"]),
    amountCents: cents(job["total_amount"]),
    owedCents: cents(job["outstanding_balance"]),
  };
}

function addressLine(address: Record<string, unknown>): string | null {
  const stateZip = [text(address["state"]), text(address["zip"])].filter(Boolean).join(" ");
  const parts = [
    text(address["street"]),
    text(address["street_line_2"]),
    text(address["city"]),
    stateZip || null,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string | null {
  if (typeof value === "number") return String(value);
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function date(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at;
}

function cents(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

// A copy of another tool's Housecall Pro jobs, as reports.royalbully.com kept them: a row per job
// with the job as the API gave it in `job_data`, and when that tool read it in `synced_at`. Its
// other columns are that tool's own reading, and aren't kept.
export type ReportsCopy = {
  rows: { job_id?: unknown; synced_at?: unknown; job_data?: unknown }[];
};

// The copy's jobs as Jobs to store for one Client, labelled as the copy they came from. A row
// with no job ID or no time read is refused, naming its place in the copy.
export function jobsOfReportsCopy(
  copy: ReportsCopy,
  { clientId, sourceName }: { clientId: string; sourceName: string },
): JobToStore[] {
  return copy.rows.map((row, i) => {
    const job = record(row.job_data);
    const id = text(job["id"]) ?? text(row.job_id);
    const readAt = date(row.synced_at);
    if (!id || !readAt) throw new Error(`Row ${i + 1} of the copy has no job ID or no time read`);
    return {
      client_id: clientId,
      jobs_crm: HOUSECALL_PRO,
      crm_job_id: id,
      source: "file",
      source_name: sourceName,
      // As the tool wrote it, to the microsecond, which a Date would cut to the millisecond.
      read_at: String(row.synced_at),
      body: JSON.stringify(row.job_data),
      payload: row.job_data,
    };
  });
}

// How many Jobs were created in a month (YYYY-MM, by Central day), what they total and what's
// still owed on them, in cents.
export function monthTotals(jobs: Job[], month: string) {
  const inMonth = jobs.filter((job) => job.createdDay?.startsWith(`${month}-`));
  const sum = (of: (job: Job) => number | null) =>
    inMonth.reduce((total, job) => total + (of(job) ?? 0), 0);
  return {
    jobs: inMonth.length,
    amountCents: sum((job) => job.amountCents),
    owedCents: sum((job) => job.owedCents),
  };
}
