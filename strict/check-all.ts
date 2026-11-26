// The one check: install, strict, migrations, build, unit tests and browser tests, in order,
// stopping at the first failure. A step that passed before for exactly the same inputs is skipped
// (strict/passed.ts). Each step's output streams as it runs; a failed one's end is printed again
// last, so the last lines of the output name the step and why it failed.
// Usage: npm run check
import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";
import { defaultBranch } from "./default-branch.ts";
import { inputsKey, passedBefore, recordPassed } from "./passed.ts";
import { repoRoot } from "./process.ts";

if (process.argv.length > 2) {
  console.error("npm run check takes no arguments: it always checks the whole repo.");
  process.exit(2);
}

const tailLines = 45;

type Command = { shown: string; command: string; args: string[] };
type Step = {
  name: string;
  run: Command;
  /** Undefined for a step that always runs; otherwise what it reads beyond the files on disk. */
  inputs: (() => string[]) | undefined;
};

/** npm when run by npm, otherwise whichever package manager ran this. */
function script(name: string): Command {
  const runner = process.env["npm_execpath"];
  const shown = `npm run ${name}`;
  if (runner?.endsWith(".js") === true) {
    return { shown, command: process.execPath, args: [runner, "run", name] };
  }
  return { shown, command: runner ?? "npm", args: ["run", name] };
}

function gitCommit(ref: string): string {
  return spawnSync("git", ["rev-parse", "--verify", "--quiet", ref], {
    cwd: repoRoot,
    encoding: "utf8",
  }).stdout.trim();
}

const filesOnly = (): string[] => [];

// GitHub's Linux runners lack Chromium's system libraries and allow installing them.
const withDeps =
  process.env["RUNNER_ENVIRONMENT"] === "github-hosted" && process.platform === "linux";
const playwright = join(repoRoot, "node_modules", "@playwright", "test", "cli.js");
const chromium = ["install", ...(withDeps ? ["--with-deps"] : []), "chromium"];

const steps: Step[] = [
  {
    name: "install",
    run: {
      shown: "bun install --frozen-lockfile",
      command: "bun",
      args: ["install", "--frozen-lockfile"],
    },
    inputs: undefined,
  },
  {
    name: "strict",
    run: script("strict"),
    // The counts are compared against the default branch, through this commit's history.
    inputs: () => [gitCommit("HEAD"), gitCommit(`refs/remotes/${defaultBranch}`)],
  },
  { name: "migrations", run: script("check:migrations"), inputs: filesOnly },
  { name: "build", run: script("build"), inputs: filesOnly },
  {
    name: "unit tests",
    run: script("test:check"),
    // Outside CI, the Docker suite is skipped when Docker isn't running.
    inputs: () => [`docker ${String(spawnSync("docker", ["info"]).status === 0)}`],
  },
  {
    name: "install Chromium",
    run: {
      shown: `playwright ${chromium.join(" ")}`,
      command: process.execPath,
      args: [playwright, ...chromium],
    },
    inputs: undefined,
  },
  { name: "browser tests", run: script("test:e2e:check"), inputs: filesOnly },
];

function runStep({ command, args }: Command): Promise<{ status: number | null; tail: string }> {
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

const started = Date.now();
const skipped: string[] = [];
for (const [index, { name, run, inputs }] of steps.entries()) {
  const step = `${String(index + 1)}/${String(steps.length)} ${name}`;
  // Read before the step runs, as a step such as the build may rewrite generated files.
  const key =
    inputs === undefined ? undefined : await inputsKey([run.shown, ...run.args], inputs());
  if (key !== undefined && (await passedBefore(key))) {
    console.log(`\n===== check ${step}: skipped, it passed before for these same inputs =====`);
    skipped.push(name);
    continue;
  }
  console.log(`\n===== check ${step}: ${run.shown} =====`);
  const stepStarted = Date.now();
  const { status, tail } = await runStep(run);
  const seconds = Math.round((Date.now() - stepStarted) / 1000);
  if (status !== 0) {
    console.log(
      `\n===== check ${step} FAILED (exit ${String(status)}, ${String(seconds)} s); its last lines =====`,
    );
    console.log(tail);
    console.log(`\nCheck failed at step ${step}. Run it alone: ${run.shown}`);
    process.exit(1);
  }
  if (key !== undefined) await recordPassed(key);
  console.log(`===== check ${step} passed (${String(seconds)} s) =====`);
}
const reused = skipped.length === 0 ? "" : `; passed before, so skipped: ${skipped.join(", ")}`;
console.log(
  `\nCheck passed: ${steps.map(({ name }) => name).join(", ")} (${String(Math.round((Date.now() - started) / 1000))} s${reused}).`,
);
