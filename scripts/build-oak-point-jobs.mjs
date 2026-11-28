// Run by hand: node scripts/build-oak-point-jobs.mjs <Client id> [copy file]
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { jobsOfReportsCopy, monthTotals, readJob, formatDollars } from "../src/lib/jobs.ts";

const [clientId, file = ".scratch/leads-dashboard/oak-point-2025/oakpoint_jobs.json"] =
  process.argv.slice(2);
if (
  clientId === undefined ||
  !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clientId)
) {
  console.error("Usage: node scripts/build-oak-point-jobs.mjs <Oak Point's Client id> [copy file]");
  process.exit(2);
}

// The copy of reports.royalbully.com's oakpoint_jobs table.
const reportsCopy = z.object({
  copied: z.string(),
  rows: z.array(z.object({ job_id: z.unknown(), synced_at: z.unknown(), job_data: z.unknown() })),
});
const copy = reportsCopy.parse(JSON.parse(readFileSync(file, "utf8")));
const jobs = jobsOfReportsCopy(copy, {
  clientId,
  sourceName: `reports.royalbully.com oakpoint_jobs, copied ${copy.copied}`,
});
const out = join(dirname(file), "oakpoint_jobs.payload.json");
writeFileSync(out, JSON.stringify(jobs));

const read = jobs.map((job) => readJob({ ...job, id: "", stored_at: job.read_at }));
const may = monthTotals(read, "2025-05");
const mayUtc = read.filter((job) => job.createdAt?.toISOString().startsWith("2025-05-") === true);
const mayUtcAmount = mayUtc.reduce((total, job) => total + (job.amountCents ?? 0), 0);
const mayUtcOwed = mayUtc.reduce((total, job) => total + (job.owedCents ?? 0), 0);
const ids = new Set(jobs.map((j) => j.crm_job_id)).size;
console.log(`${String(jobs.length)} Jobs (${String(ids)} job IDs)`);
console.log(`written to ${out}, ${String(Math.ceil(jobs.length / 200))} chunks of 200`);
console.log(
  `May 2025 by Central day: ${String(may.jobs)} Jobs, ${formatDollars(may.amountCents)}, ` +
    `${formatDollars(may.owedCents)} still owed`,
);
console.log(
  `May 2025 by UTC day:     ${String(mayUtc.length)} Jobs, ${formatDollars(mayUtcAmount)}, ` +
    `${formatDollars(mayUtcOwed)} still owed`,
);
