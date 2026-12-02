// Runs parts of the check in order, stopping at the first failure, except that the browser specs
// missing from e2e/spec-map.ts still run, with the parts that always run before them, as no pass
// can stand in for them. A part whose key has a pass is skipped. Each part's output streams as it
// runs; a failed one's end is printed again last, so the last lines of the output name the part
// and why it failed.
import { spawn } from "node:child_process";
import { repeats, specRunsVariable } from "../e2e/spec-runs.ts";
import { type SpecRun, specRuns, specRunsFor, unmappedSpecs } from "./browser-specs.ts";
import type { Part } from "./parts.ts";
import {
  type Claim,
  type Command,
  full,
  hasPass,
  objectIds,
  partKey,
  recordPass,
  unclaimedPaths,
} from "./passes.ts";
import { repoRoot } from "./process.ts";

const tailLines = 45;

function runCommand({
  command,
  args,
  env,
}: Command): Promise<{ status: number | null; tail: string }> {
  return new Promise((done, fail) => {
    // npm and bun are found through PATH and .cmd files on Windows, which only a shell does.
    const shell = process.platform === "win32" && !command.endsWith(".exe");
    const child = spawn(command, args, {
      cwd: repoRoot,
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
      shell,
    });
    let kept = "";
    for (const [from, to] of [
      [child.stdout, process.stdout],
      [child.stderr, process.stderr],
    ] as const) {
      from.setEncoding("utf8").on("data", (chunk: string) => {
        to.write(chunk);
        kept = (kept + chunk).slice(-20_000);
      });
    }
    child.on("error", fail);
    child.on("close", (status) => {
      const lines = kept.trimEnd().split(/\r?\n/u).slice(-tailLines);
      done({ status, tail: lines.join("\n") });
    });
  });
}

const skippedLine = (label: string, key: string) =>
  `\n===== check ${label}: skipped, it has a pass for key ${key} =====`;

/** The browser specs to run, saying which run 3 times and which record no pass. */
function describeSpecRuns(toRun: readonly SpecRun[]): string {
  const said = toRun.map(({ spec, key, repeated }) => {
    const times = repeated ? `${String(repeats)} times, as the branch added or edited it` : "once";
    const unmapped = key === undefined ? "; not in e2e/spec-map.ts, so it records no pass" : "";
    return `  ${spec}: ${times}${unmapped}`;
  });
  return ["Browser specs without a pass:", ...said].join("\n");
}

const claimsOf = (every: readonly Part[]): Claim[] =>
  every.flatMap((part) =>
    part.kind === "reused" ? [part] : part.kind === "per spec" ? [{ reads: part.claims }] : [],
  );

/**
 * Whether a file no part of the whole check claims is there, saying which. While one is, every
 * part reads every file, so no edit could reuse a pass.
 */
export async function anyUnclaimed(every: readonly Part[]): Promise<boolean> {
  const unclaimed = unclaimedPaths(claimsOf(every), await objectIds(repoRoot));
  if (unclaimed.length === 0) return false;
  console.error(
    `No part reads ${unclaimed.join(", ")}: add each to a part's reads in strict/parts.ts, or to affectsNoCheck in strict/passes.ts.`,
  );
  return true;
}

/**
 * Whether every part passed or had passed before. A part's key is made with what every part of the
 * check claims, so running some of them keys each as the whole check would.
 */
export async function runParts(parts: Part[], every: readonly Part[] = parts): Promise<boolean> {
  const started = Date.now();
  const skipped: string[] = [];
  const claims = claimsOf(every);

  /**
   * Each pass the run earned, with how to read its key again. A file saved while a part ran
   * changes its key: the part ran on something else, so it records no pass.
   */
  const earned: { key: string; now: () => Promise<string | undefined> }[] = [];
  const specsNow = new Map<Part, Promise<SpecRun[]>>();
  const record = async () => {
    let changed = 0;
    for (const { key, now } of earned) {
      if ((await now()) === key) recordPass(key);
      else changed += 1;
    }
    if (changed > 0)
      console.log(
        `${String(changed)} passed but recorded no pass: a file they read changed while the check ran.`,
      );
  };
  /** Why each part that failed did, printed again last. */
  const failures: string[] = [];

  /** After a failure: whether a browser specs part is still to come with specs not in the map. */
  const unmappedToCome = (index: number) =>
    parts.slice(index + 1).some(({ kind }) => kind === "per spec") &&
    unmappedSpecs(repoRoot).length > 0;

  /** Runs the command, and says why if it failed. */
  const runAndReport = async (label: string, run: Command): Promise<boolean> => {
    console.log(`\n===== check ${label}: ${run.shown} =====`);
    const partStarted = Date.now();
    const { status, tail } = await runCommand(run);
    const partSeconds = Math.round((Date.now() - partStarted) / 1000);
    if (status !== 0) {
      const failedAfter = Math.round((Date.now() - started) / 1000);
      failures.push(
        [
          `\n===== check ${label} FAILED (exit ${String(status)}, ${String(partSeconds)} s); its last lines =====`,
          tail,
          `\nCheck failed at part ${label} (${String(failedAfter)} s). Run it alone: ${run.shown}`,
        ].join("\n"),
      );
      return false;
    }
    console.log(`===== check ${label} passed (${String(partSeconds)} s) =====`);
    return true;
  };

  for (const [index, part] of parts.entries()) {
    const label = `${String(index + 1)}/${String(parts.length)} ${part.name}`;
    const failed = failures.length > 0;
    if (part.kind === "per spec") {
      const runs = await specRuns(part.run, claims, repoRoot);
      const toRun = runs.filter(({ spec, key: specKey }) => {
        if (failed) return specKey === undefined;
        if (specKey === undefined || !hasPass(specKey)) return true;
        console.log(skippedLine(`${label}: ${spec}`, specKey));
        skipped.push(`${part.name}: ${spec}`);
        return false;
      });
      if (toRun.length === 0) continue;
      console.log(`\n${describeSpecRuns(toRun)}`);
      const env = { [specRunsVariable]: JSON.stringify(specRunsFor(toRun)) };
      if (!(await runAndReport(label, { ...part.run, env })) || failed) continue;
      for (const { spec, key: specKey } of toRun) {
        if (specKey === undefined) continue;
        const now = async () => {
          if (!specsNow.has(part)) specsNow.set(part, specRuns(part.run, claims, repoRoot));
          return (await specsNow.get(part))?.find((run) => run.spec === spec)?.key;
        };
        earned.push({ key: specKey, now });
      }
      continue;
    }
    if (failed) {
      if (part.kind === "always" && unmappedToCome(index)) await runAndReport(label, part.run);
      continue;
    }
    // Read before the part runs, as a part such as the build may rewrite generated files.
    const key = part.kind === "reused" ? await partKey(part, claims) : undefined;
    if (key !== undefined && hasPass(key)) {
      console.log(skippedLine(label, key));
      skipped.push(part.name);
      continue;
    }
    if (!(await runAndReport(label, part.run))) {
      if (unmappedToCome(index)) {
        console.log(
          "\nA part failed, but the browser specs missing from e2e/spec-map.ts still run.",
        );
      }
      continue;
    }
    if (key !== undefined && part.kind === "reused") {
      const reused = part;
      earned.push({ key, now: () => partKey(reused, claims) });
    }
  }
  await record();
  if (failures.length > 0) {
    console.log(failures.join("\n"));
    return false;
  }
  const skips = skipped.length === 0 ? "" : `; passed before, so skipped: ${skipped.join(", ")}`;
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(
    `\nCheck passed: ${parts.map(({ name }) => name).join(", ")} (${String(seconds)} s${skips}).`,
  );
  if (full()) console.log("CHECK_FULL=1, so no pass was reused.");
  return true;
}
