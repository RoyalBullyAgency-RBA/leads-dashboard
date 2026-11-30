// One job of the GitHub check: the parts of `npm run check` strict/ci-jobs.ts gives it, in the
// check's order, stopping at the first failure as the check does.
// Usage: npm run check:job -- <job>
import { ciJob, ciJobs, partsOf } from "./ci-jobs.ts";
import { parts } from "./parts.ts";
import { anyUnclaimed, runParts } from "./run-parts.ts";

const [name = "", ...rest] = process.argv.slice(2);
const job = ciJob(name);
if (job === undefined || rest.length > 0) {
  const names = ciJobs.map((each) => each.name).join(", ");
  console.error(`Usage: npm run check:job -- <job>, one of ${names}.`);
  process.exit(2);
}

if ((await anyUnclaimed(parts)) || !(await runParts(partsOf(job, parts), parts))) process.exit(1);
