import { describe, expect, it } from "vitest";
import {
  exactInstant,
  formatDollars,
  jobsOfReportsCopy,
  monthTotals,
  readJob,
  readJobs,
  type StoredJob,
} from "@/lib/jobs";
import { defined } from "./defined";

let nextId = 1;

function hcpJob(extra: Record<string, unknown> = {}, customer: Record<string, unknown> = {}) {
  return {
    id: "job_made_up_1",
    work_status: "scheduled",
    total_amount: 123456,
    outstanding_balance: 5,
    created_at: "2025-05-01T04:30:00Z",
    schedule: { scheduled_start: "2025-05-03T14:00:00Z", scheduled_end: null },
    address: {
      street: "1 Example St",
      street_line_2: null,
      city: "Testville",
      state: "TX",
      zip: "75000",
    },
    customer: {
      id: "cus_made_up_1",
      first_name: "Pat",
      last_name: "Example",
      email: "pat@example.test",
      mobile_number: null,
      home_number: null,
      work_number: null,
      ...customer,
    },
    ...extra,
  };
}

function stored(payload: Record<string, unknown>, readAt = "2025-12-02T10:00:00Z"): StoredJob {
  return {
    id: `row-${String(nextId++)}`,
    client_id: "client-a",
    jobs_crm: "Housecall Pro",
    crm_job_id: String(payload["id"]),
    source: "file",
    source_name: "Made-up export",
    read_at: readAt,
    stored_at: readAt,
    body: JSON.stringify(payload),
    payload,
  };
}

describe("readJob, a Housecall Pro job", () => {
  it("reads mobile, home and work numbers, each as given and as ten digits", () => {
    const job = readJob(
      stored(
        hcpJob(
          {},
          {
            mobile_number: "(214) 555-0101",
            home_number: "+1 972-555-0102",
            work_number: "00 1 469 555 0103",
          },
        ),
      ),
    );
    expect(job.phones).toEqual([
      { kind: "mobile", given: "(214) 555-0101", tenDigits: "2145550101" },
      { kind: "home", given: "+1 972-555-0102", tenDigits: "9725550102" },
      { kind: "work", given: "00 1 469 555 0103", tenDigits: "4695550103" },
    ]);
  });

  it("keeps a number of fewer than ten digits as given, with no ten digits", () => {
    const job = readJob(stored(hcpJob({}, { mobile_number: "555-0105" })));
    expect(job.phones).toEqual([{ kind: "mobile", given: "555-0105", tenDigits: null }]);
  });

  it("reads a job with no phone with none", () => {
    expect(readJob(stored(hcpJob())).phones).toEqual([]);
    expect(readJob(stored(hcpJob({}, { mobile_number: "  " }))).phones).toEqual([]);
  });

  it("reads amounts in cents as dollars and cents", () => {
    const job = readJob(stored(hcpJob()));
    expect(job.amountCents).toBe(123456);
    expect(job.owedCents).toBe(5);
    expect(formatDollars(job.amountCents)).toBe("$1,234.56");
    expect(formatDollars(job.owedCents)).toBe("$0.05");
    expect(formatDollars(null)).toBe("");
  });

  it("reads the customer, the dates, the status and the CRM's IDs", () => {
    const job = readJob(stored(hcpJob()));
    expect(job).toMatchObject({
      jobsCrm: "Housecall Pro",
      crmJobId: "job_made_up_1",
      crmCustomerId: "cus_made_up_1",
      customerName: "Pat Example",
      email: "pat@example.test",
      address: "1 Example St, Testville, TX 75000",
      status: "scheduled",
      source: "file",
      sourceName: "Made-up export",
    });
    expect(job.createdAt?.toISOString()).toBe("2025-05-01T04:30:00.000Z");
    // The day is Central's, as every day in the app: 04:30 UTC on 1 May is still 30 April there.
    expect(job.createdDay).toBe("2025-04-30");
    expect(job.scheduledAt?.toISOString()).toBe("2025-05-03T14:00:00.000Z");
    expect(job.readAt.toISOString()).toBe("2025-12-02T10:00:00.000Z");
  });

  it("reads a job missing its customer and dates with nothing for them", () => {
    const job = readJob(
      stored({ id: "job_bare", customer: null, schedule: null, created_at: "not a date" }),
    );
    expect(job).toMatchObject({
      crmJobId: "job_bare",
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
    });
  });
});

describe("readJobs, a Client's Jobs", () => {
  it("reads each Job by its newest version, keeping the earlier reads", () => {
    const first = stored(hcpJob({ work_status: "scheduled" }), "2025-12-02T10:00:00Z");
    const later = stored(
      hcpJob({ work_status: "complete rated", outstanding_balance: 0 }),
      "2026-01-05T10:00:00Z",
    );
    const other = stored(hcpJob({ id: "job_made_up_2" }), "2025-12-02T10:00:00Z");
    const jobs = readJobs([later, other, first]);
    expect(jobs.map(({ job }) => [job.crmJobId, job.status])).toEqual([
      ["job_made_up_1", "complete rated"],
      ["job_made_up_2", "scheduled"],
    ]);
    expect(defined(jobs[0]).reads.map((read) => [read.status, read.owedCents])).toEqual([
      ["complete rated", 0],
      ["scheduled", 5],
    ]);
  });
});

describe("readJobs, which version is current", () => {
  const at = (status: string, readAt: string, storedAt: string) => ({
    ...stored(hcpJob({ work_status: status }), readAt),
    stored_at: storedAt,
  });

  it("follows the time read to the microsecond, not the order stored", () => {
    // The complete read is 333 microseconds newer, but stored first: both fall in one millisecond.
    const complete = at(
      "complete",
      "2025-12-02T10:00:00.123456+00:00",
      "2026-01-01T00:00:01+00:00",
    );
    const scheduled = at(
      "scheduled",
      "2025-12-02T10:00:00.123123+00:00",
      "2026-01-01T00:00:02+00:00",
    );
    const { job, reads } = defined(readJobs([scheduled, complete])[0]);
    expect(job.status).toBe("complete");
    expect(reads.map((read) => read.status)).toEqual(["complete", "scheduled"]);
  });

  it("compares times by the instant they name, whatever their offset", () => {
    // 04:00:00.6 in UTC-6 is 10:00:00.6 UTC, a tenth of a second after the other read.
    const utc = at("scheduled", "2025-12-02T10:00:00.5+00:00", "2026-01-01T00:00:02+00:00");
    const central = at("complete", "2025-12-02T04:00:00.6-06:00", "2026-01-01T00:00:01+00:00");
    expect(defined(readJobs([utc, central])[0]).job.status).toBe("complete");
  });

  it("takes the one stored last, to the microsecond, when two were read at once", () => {
    const first = at("scheduled", "2025-12-02T10:00:00Z", "2026-01-01T00:00:00.000001+00:00");
    const second = at("complete", "2025-12-02T10:00:00Z", "2026-01-01T00:00:00.000002+00:00");
    expect(defined(readJobs([second, first])[0]).job.status).toBe("complete");
  });
});

describe("exactInstant", () => {
  it("reads a timestamp to the microsecond as one number", () => {
    expect(exactInstant("1970-01-01T00:00:00Z")).toBe(0n);
    expect(exactInstant("1970-01-01 00:00:01.000001+00")).toBe(1_000_001_000n);
    expect(exactInstant("2025-12-02T04:00:00-06:00")).toBe(exactInstant("2025-12-02T10:00:00Z"));
    expect(exactInstant("2024-02-29T00:00:00.5+05:30")).toBe(
      BigInt(Date.UTC(2024, 1, 28, 18, 30)) * 1_000_000n + 500_000_000n,
    );
  });

  it("refuses what isn't a timestamp with its zone", () => {
    expect(() => exactInstant("2025-12-02")).toThrow("Not a timestamp with its zone: 2025-12-02");
  });
});

describe("jobsOfReportsCopy, another tool's copy of Housecall Pro jobs", () => {
  const copy = {
    rows: [
      {
        job_id: "job_a",
        synced_at: "2025-12-02T09:00:00.123456+00:00",
        job_data: hcpJob({ id: "job_a" }),
      },
      {
        job_id: "job_b",
        synced_at: "2025-12-02T09:00:01.5+00:00",
        job_data: hcpJob({ id: "job_b" }),
      },
    ],
  };

  it("gives each job as a Housecall Pro Job of the Client, read when the tool read it", () => {
    const rows = jobsOfReportsCopy(copy, { clientId: "client-a", sourceName: "Made-up copy" });
    const withoutTheJob = (row: Record<string, unknown>) =>
      Object.fromEntries(
        Object.entries(row).filter(([key]) => key !== "body" && key !== "payload"),
      );
    expect(rows.map(withoutTheJob)).toEqual([
      {
        client_id: "client-a",
        jobs_crm: "Housecall Pro",
        crm_job_id: "job_a",
        source: "file",
        source_name: "Made-up copy",
        read_at: "2025-12-02T09:00:00.123456+00:00",
      },
      {
        client_id: "client-a",
        jobs_crm: "Housecall Pro",
        crm_job_id: "job_b",
        source: "file",
        source_name: "Made-up copy",
        read_at: "2025-12-02T09:00:01.5+00:00",
      },
    ]);
    const first = defined(rows[0]);
    const job = defined(copy.rows[0]).job_data;
    expect(first.payload).toEqual(job);
    expect(JSON.parse(first.body)).toEqual(job);
  });

  it("refuses a row with no job ID or no time read", () => {
    const bad = {
      rows: [defined(copy.rows[0]), { synced_at: null, job_data: hcpJob({ id: "job_c" }) }],
    };
    expect(() => jobsOfReportsCopy(bad, { clientId: "c", sourceName: "s" })).toThrow(
      "Row 2 of the copy has no job ID or no time read",
    );
  });
});

describe("monthTotals", () => {
  it("counts the Jobs created in a month by Central day, with their totals and what's owed", () => {
    const jobs = [
      // 1 May 03:00 UTC is still 30 April in Central.
      hcpJob({ id: "j1", created_at: "2025-05-01T03:00:00Z", total_amount: 100_00 }),
      hcpJob({ id: "j2", created_at: "2025-05-01T06:00:00Z", total_amount: 250_50 }),
      hcpJob({ id: "j3", created_at: "2025-05-31T23:00:00Z", outstanding_balance: 1_00 }),
      hcpJob({ id: "j4", created_at: "2025-06-01T04:59:00Z" }),
    ].map((job) => readJob(stored(job)));
    // j2, j3, and j4, whose 04:59 UTC on 1 June is still 31 May in Central.
    expect(monthTotals(jobs, "2025-05")).toEqual({
      jobs: 3,
      amountCents: 250_50 + 123456 + 123456,
      owedCents: 5 + 1_00 + 5,
    });
  });
});
