// Reads the copy of Oak Point's Housecall Pro jobs from reports.royalbully.com (#226) into Jobs to
// store, as one JSON array for public.store_jobs (supabase/migrations/*_jobs.sql), written next
// to the copy. Run it once, by hand, from a checkout that holds the ignored copy:
//
//   node scripts/build-oak-point-jobs.mjs <Oak Point's Client id> [copy file]
//
// It prints counts and totals only, among them May 2025 as the Jobs module reads it, to check
// before loading. Nothing is sent anywhere: the payload goes to store_jobs in chunks, and loading
// it again stores nothing. The copy's own `revenue` column was never copied: two of that tool's
// code paths stored it 100x apart, so only Housecall Pro's own amounts are read.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { jobsOfReportsCopy, monthTotals, readJob, formatDollars } from "../src/lib/jobs.ts";

const [clientId, file = ".scratch/leads-dashboard/oak-point-2025/oakpoint_jobs.json"] =
  process.argv.slice(2);
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clientId ?? "")) {
  console.error("Usage: node scripts/build-oak-point-jobs.mjs <Oak Point's Client id> [copy file]");
  process.exit(2);
}

const copy = JSON.parse(readFileSync(file, "utf8"));
const jobs = jobsOfReportsCopy(copy, {
  clientId,
  sourceName: `reports.royalbully.com oakpoint_jobs, copied ${copy.copied}`,
});
const out = join(dirname(file), "oakpoint_jobs.payload.json");
writeFileSync(out, JSON.stringify(jobs));

const read = jobs.map((job) => readJob({ ...job, id: "", stored_at: job.read_at }));
const may = monthTotals(read, "2025-05");
const mayUtc = read.filter((job) => job.createdAt?.toISOString().startsWith("2025-05-"));
const cents = (of) => mayUtc.reduce((total, job) => total + (of(job) ?? 0), 0);
console.log(`${jobs.length} Jobs (${new Set(jobs.map((j) => j.crm_job_id)).size} job IDs)`);
console.log(`written to ${out}, ${Math.ceil(jobs.length / 200)} chunks of 200`);
console.log(
  `May 2025 by Central day: ${may.jobs} Jobs, ${formatDollars(may.amountCents)}, ` +
    `${formatDollars(may.owedCents)} still owed`,
);
console.log(
  `May 2025 by UTC day:     ${mayUtc.length} Jobs, ${formatDollars(cents((j) => j.amountCents))}, ` +
    `${formatDollars(cents((j) => j.owedCents))} still owed`,
);
