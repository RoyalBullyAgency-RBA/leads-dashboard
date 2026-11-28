// The GitHub check's jobs run every part of the check, and the workflow runs every job.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { ciJobs, gateJobs, partsOf, passedOutputs, workflowJobs } from "./ci-jobs.ts";
import { parts } from "./parts.ts";
import { repoRoot } from "./process.ts";

const partNames = parts.map(({ name }) => name);
const jobNames = ciJobs.map(({ name }) => name).sort();
const workflow = readFileSync(join(repoRoot, ".github", "workflows", "check.yml"), "utf8");

test("every part of the check is in a job", () => {
  const inSome = new Set(ciJobs.flatMap((job) => partsOf(job, parts).map(({ name }) => name)));
  expect(partNames.filter((name) => !inSome.has(name))).toEqual([]);
});

test("each job names only parts of the check, and installs first", () => {
  for (const job of ciJobs) {
    expect(
      job.parts.filter((name) => !partNames.includes(name)),
      job.name,
    ).toEqual([]);
    expect(partsOf(job, parts)[0]?.name, job.name).toBe("install");
  }
});

test("the workflow's matrix runs every job, and only those", () => {
  expect(workflowJobs(workflow)?.sort()).toEqual(jobNames);
});

// A job GitHub cancels before it starts can leave needs.part.result at success, so the gate also
// needs each job's own output.
test("each job says it passed, and the gate needs every job to have said so", () => {
  expect(passedOutputs(workflow).sort()).toEqual(jobNames);
  expect(gateJobs(workflow)?.sort()).toEqual(jobNames);
});

test("the passed outputs and the gate's jobs are read from their lines", () => {
  const outputs =
    "      a: ${{ steps.passed.outputs.a }}\n      b: ${{ steps.passed.outputs.c }}\n";
  expect(passedOutputs(outputs)).toEqual(["a"]);
  expect(gateJobs("          for job in a b; do\n")).toEqual(["a", "b"]);
  expect(gateJobs("          for job in; do\n")).toBeUndefined();
});

test("the workflow's matrix is read from its one line", () => {
  expect(workflowJobs("matrix:\n        job: [a, b ,c]\n")).toEqual(["a", "b", "c"]);
  expect(workflowJobs("matrix:\n        job:\n          - a\n")).toBeUndefined();
});
