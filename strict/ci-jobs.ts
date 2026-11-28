// The GitHub check's jobs (.github/workflows/check.yml), which run at once. Each runs some parts of
// `npm run check` with CHECK_FULL=1, through strict/check-job.ts, and together they run every part.
import type { Part } from "./parts.ts";

export type CiJob = { name: string; parts: readonly string[] };

export const ciJobs: readonly CiJob[] = [
  { name: "strict", parts: ["install", "strict"] },
  { name: "tests", parts: ["install", "strict-tooling tests", "migrations", "unit tests"] },
  { name: "build", parts: ["install", "build"] },
  { name: "browser", parts: ["install", "install Chromium", "browser tests"] },
];

export const ciJob = (name: string) => ciJobs.find((job) => job.name === name);

/** The job's parts, in the check's order. */
export function partsOf(job: CiJob, every: readonly Part[]): Part[] {
  return every.filter(({ name }) => job.parts.includes(name));
}

/** The jobs the workflow's matrix lists, or undefined when it lists none on one line. */
export function workflowJobs(workflow: string): string[] | undefined {
  const list = /^\s+job: \[([^\]]*)\]\s*$/mu.exec(workflow)?.[1];
  return list?.split(",").map((job) => job.trim());
}

/** The jobs that declare an output of their own name, set by the step that runs after their parts. */
export function passedOutputs(workflow: string): string[] {
  return [...workflow.matchAll(/^\s+(\w+): \$\{\{ steps\.passed\.outputs\.(\w+) \}\}\s*$/gmu)]
    .filter(([, output, step]) => output === step)
    .map(([, output]) => output ?? "");
}

/** The jobs the gate needs to have said they passed, or undefined when it loops over none. */
export function gateJobs(workflow: string): string[] | undefined {
  return /^\s+for job in ([\w ]+); do\s*$/mu.exec(workflow)?.[1]?.trim().split(/\s+/u);
}
