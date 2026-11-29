// Relative imports only: scripts/build-oak-point-jobs.mjs runs this under Node.
import { phoneMatchDigits } from "./phone-match.ts";

const HOUSECALL_PRO = "Housecall Pro";

export const JOB_SOURCES = ["API", "file"] as const;

export type StoredJob = {
  id: string;
  client_id: string;
  jobs_crm: string;
  crm_job_id: string;
  source: (typeof JOB_SOURCES)[number];
  source_name: string;
  read_at: string;
  stored_at: string;
  body: string;
  payload: unknown;
};

export type JobToStore = Omit<StoredJob, "id" | "stored_at">;

type JobPhone = {
  kind: "mobile" | "home" | "work";
  given: string;
  tenDigits: string | null;
};

export type Job = {
  jobsCrm: string;
  crmJobId: string;
  crmCustomerId: string | null;
  customerName: string | null;
  phones: JobPhone[];
  email: string | null;
  address: string | null;
  createdAt: Date | null;
  createdDay: string | null;
  scheduledAt: Date | null;
  status: string | null;
  amountCents: number | null;
  owedCents: number | null;
  readAt: Date;
  source: StoredJob["source"];
  sourceName: string;
};

export type ClientJob = { job: Job; reads: Job[] };

const CENTRAL_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" });
const DOLLARS = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function formatDollars(amountCents: number | null): string {
  return amountCents === null ? "" : DOLLARS.format(amountCents / 100);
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

export function readJobs(stored: StoredJob[]): ClientJob[] {
  const byJob = new Map<string, [StoredJob, ...StoredJob[]]>();
  for (const row of stored) {
    const key = JSON.stringify([row.client_id, row.jobs_crm, row.crm_job_id]);
    const versions = byJob.get(key);
    if (versions === undefined) byJob.set(key, [row]);
    else versions.push(row);
  }
  // A Date would cut the database's microseconds.
  const newestFirst = (a: StoredJob, b: StoredJob) => {
    const byRead = compare(exactInstant(b.read_at), exactInstant(a.read_at));
    return byRead !== 0 ? byRead : compare(exactInstant(b.stored_at), exactInstant(a.stored_at));
  };
  return [...byJob.values()]
    .map((versions) => {
      const [newest, ...older] = versions.sort(newestFirst);
      const job = readJob(newest);
      return { job, reads: [job, ...older.map(readJob)] };
    })
    .sort((a, b) => {
      // Two Jobs with no creation time give NaN, and fall to their IDs.
      const byCreated =
        (b.job.createdAt?.getTime() ?? -Infinity) - (a.job.createdAt?.getTime() ?? -Infinity);
      return byCreated !== 0 && !Number.isNaN(byCreated)
        ? byCreated
        : a.job.crmJobId.localeCompare(b.job.crmJobId);
    });
}

const compare = (a: bigint, b: bigint) => (a > b ? 1 : a < b ? -1 : 0);

const TIMESTAMP =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(?:(Z)|([+-])(\d{2})(?::?(\d{2}))?)$/i;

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

// Howard Hinnant's days_from_civil.
function daysSince1970(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const dayOfEra =
    yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}

function housecallPro(payload: unknown): Partial<Job> {
  const job = record(payload);
  const customer = record(job["customer"]);
  const createdAt = date(job["created_at"]);
  const phones: JobPhone[] = [];
  for (const kind of ["mobile", "home", "work"] as const) {
    const given = text(customer[`${kind}_number`]);
    if (given !== null) phones.push({ kind, given, tenDigits: phoneMatchDigits(given) });
  }
  const name = [text(customer["first_name"]), text(customer["last_name"])].filter(Boolean);
  return {
    crmCustomerId: text(customer["id"]),
    customerName: name.length > 0 ? name.join(" ") : text(customer["company"]),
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
    stateZip === "" ? null : stateZip,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value));
}

function text(value: unknown): string | null {
  if (typeof value === "number") return String(value);
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function date(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at;
}

function cents(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

export type ReportsCopy = {
  rows: { job_id?: unknown; synced_at?: unknown; job_data?: unknown }[];
};

export function jobsOfReportsCopy(
  copy: ReportsCopy,
  { clientId, sourceName }: { clientId: string; sourceName: string },
): JobToStore[] {
  return copy.rows.map((row, i) => {
    const job = record(row.job_data);
    const id = text(job["id"]) ?? text(row.job_id);
    const readAt = date(row.synced_at);
    if (id === null || readAt === null)
      throw new Error(`Row ${String(i + 1)} of the copy has no job ID or no time read`);
    return {
      client_id: clientId,
      jobs_crm: HOUSECALL_PRO,
      crm_job_id: id,
      source: "file",
      source_name: sourceName,
      // A Date would cut its microseconds.
      read_at: String(row.synced_at),
      body: JSON.stringify(row.job_data),
      payload: row.job_data,
    };
  });
}

export function monthTotals(jobs: Job[], month: string) {
  const inMonth = jobs.filter((job) => job.createdDay?.startsWith(`${month}-`) === true);
  const sum = (of: (job: Job) => number | null) =>
    inMonth.reduce((total, job) => total + (of(job) ?? 0), 0);
  return {
    jobs: inMonth.length,
    amountCents: sum((job) => job.amountCents),
    owedCents: sum((job) => job.owedCents),
  };
}
