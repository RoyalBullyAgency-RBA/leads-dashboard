// Runs parts of the check in order, stopping at the first failure. A part whose key has a pass is
// skipped. Each part's output streams as it runs; a failed one's end is printed again last, so the
// last lines of the output name the part and why it failed.
import { spawn } from "node:child_process";
import type { Part } from "./parts.ts";
import { type Command, full, hasPass, partKey, recordPass, trusted } from "./passes.ts";
import { repoRoot } from "./process.ts";

const tailLines = 45;

function runCommand({ command, args }: Command): Promise<{ status: number | null; tail: string }> {
  return new Promise((done, fail) => {
    // npm and bun are found through PATH and .cmd files on Windows, which only a shell does.
    const shell = process.platform === "win32" && !command.endsWith(".exe");
    const child = spawn(command, args, { cwd: repoRoot, stdio: ["ignore", "pipe", "pipe"], shell });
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

/** Whether every part passed or had passed before. */
export async function runParts(parts: Part[]): Promise<boolean> {
  const started = Date.now();
  const skipped: string[] = [];
  const reused = parts.flatMap((part) => (part.reused ? [part] : []));
  for (const [index, part] of parts.entries()) {
    const label = `${String(index + 1)}/${String(parts.length)} ${part.name}`;
    // Read before the part runs, as a part such as the build may rewrite generated files.
    const key = part.reused ? await partKey(part, reused) : undefined;
    if (key !== undefined && hasPass(key)) {
      console.log(`\n===== check ${label}: skipped, it has a pass for key ${key} =====`);
      skipped.push(part.name);
      continue;
    }
    console.log(`\n===== check ${label}: ${part.run.shown} =====`);
    const partStarted = Date.now();
    const { status, tail } = await runCommand(part.run);
    const partSeconds = Math.round((Date.now() - partStarted) / 1000);
    if (status !== 0) {
      console.log(
        `\n===== check ${label} FAILED (exit ${String(status)}, ${String(partSeconds)} s); its last lines =====`,
      );
      console.log(tail);
      const failedAfter = Math.round((Date.now() - started) / 1000);
      console.log(
        `\nCheck failed at part ${label} (${String(failedAfter)} s). Run it alone: ${part.run.shown}`,
      );
      return false;
    }
    if (key !== undefined) recordPass(key);
    console.log(`===== check ${label} passed (${String(partSeconds)} s) =====`);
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
