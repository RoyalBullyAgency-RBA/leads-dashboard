// Runs parts of the check in order, stopping at the first failure. A part whose key has a pass is
// skipped. Each part's output streams as it runs; a failed one's end is printed again last, so the
// last lines of the output name the part and why it failed.
import { spawn } from "node:child_process";
import { repeats, specRunsVariable } from "../e2e/spec-runs.ts";
import { type SpecRun, specRuns, specRunsFor } from "./browser-specs.ts";
import type { Part } from "./parts.ts";
import { type Claim, type Command, full, hasPass, partKey, recordPass, trusted } from "./passes.ts";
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

/** Whether every part passed or had passed before. */
export async function runParts(parts: Part[]): Promise<boolean> {
  const started = Date.now();
  const skipped: string[] = [];
  const claims: Claim[] = parts.flatMap((part) =>
    part.kind === "reused" ? [part] : part.kind === "per spec" ? [{ reads: part.claims }] : [],
  );

  /** Runs the command, and says why if it failed. */
  const runAndReport = async (label: string, run: Command): Promise<boolean> => {
    console.log(`\n===== check ${label}: ${run.shown} =====`);
    const partStarted = Date.now();
    const { status, tail } = await runCommand(run);
    const partSeconds = Math.round((Date.now() - partStarted) / 1000);
    if (status !== 0) {
      console.log(
        `\n===== check ${label} FAILED (exit ${String(status)}, ${String(partSeconds)} s); its last lines =====`,
      );
      console.log(tail);
      const failedAfter = Math.round((Date.now() - started) / 1000);
      console.log(
        `\nCheck failed at part ${label} (${String(failedAfter)} s). Run it alone: ${run.shown}`,
      );
      return false;
    }
    console.log(`===== check ${label} passed (${String(partSeconds)} s) =====`);
    return true;
  };

  for (const [index, part] of parts.entries()) {
    const label = `${String(index + 1)}/${String(parts.length)} ${part.name}`;
    if (part.kind === "per spec") {
      const runs = await specRuns(part.run, claims, repoRoot);
      const toRun = runs.filter(({ spec, key: specKey }) => {
        if (specKey === undefined || !hasPass(specKey)) return true;
        console.log(skippedLine(`${label}: ${spec}`, specKey));
        skipped.push(`${part.name}: ${spec}`);
        return false;
      });
      if (toRun.length === 0) continue;
      console.log(`\n${describeSpecRuns(toRun)}`);
      const env = { [specRunsVariable]: JSON.stringify(specRunsFor(toRun)) };
      if (!(await runAndReport(label, { ...part.run, env }))) return false;
      for (const { key: specKey } of toRun) if (specKey !== undefined) recordPass(specKey);
      continue;
    }
    // Read before the part runs, as a part such as the build may rewrite generated files.
    const key = part.kind === "reused" ? await partKey(part, claims) : undefined;
    if (key !== undefined && hasPass(key)) {
      console.log(skippedLine(label, key));
      skipped.push(part.name);
      continue;
    }
    if (!(await runAndReport(label, part.run))) return false;
    if (key !== undefined) recordPass(key);
  }
  const skips = skipped.length === 0 ? "" : `; passed before, so skipped: ${skipped.join(", ")}`;
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(
    `\nCheck passed: ${parts.map(({ name }) => name).join(", ")} (${String(seconds)} s${skips}).`,
  );
  if (full()) console.log("CHECK_FULL=1, so no pass was reused.");
  if (!trusted()) {
    console.log("No pass recorded: only the orchestrator's run (ORCHESTRATOR_TRUSTED=1) records.");
  }
  return true;
}
