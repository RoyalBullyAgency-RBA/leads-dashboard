// The one check: strict, migrations, build, unit tests and browser tests, in order, stopping at the
// first failure. Each step's output streams as it runs; a failed one's end is printed again last,
// so the last lines of the output name the step and why it failed.
// Usage: bun install --frozen-lockfile && npm run check
import { spawn } from "node:child_process";
import { join } from "node:path";
import { repoRoot } from "./process.ts";

if (process.argv.length > 2) {
  console.error("npm run check takes no arguments: it always checks the whole repo.");
  process.exit(2);
}

const tailLines = 45;

/** npm when run by npm, otherwise whichever package manager ran this. */
function script(name: string): Step["run"] {
  const runner = process.env["npm_execpath"];
  const shown = `npm run ${name}`;
  if (runner?.endsWith(".js") === true) {
    return { shown, command: process.execPath, args: [runner, "run", name] };
  }
  return { shown, command: runner ?? "npm", args: ["run", name] };
}

type Step = { name: string; run: { shown: string; command: string; args: string[] } };

// GitHub's Linux runners lack Chromium's system libraries and allow installing them.
const withDeps =
  process.env["RUNNER_ENVIRONMENT"] === "github-hosted" && process.platform === "linux";
const playwright = join(repoRoot, "node_modules", "@playwright", "test", "cli.js");

const install = ["install", ...(withDeps ? ["--with-deps"] : []), "chromium"];
const steps: Step[] = [
  { name: "strict", run: script("strict") },
  { name: "migrations", run: script("check:migrations") },
  { name: "build", run: script("build") },
  { name: "unit tests", run: script("test:check") },
  {
    name: "install Chromium",
    run: {
      shown: `playwright ${install.join(" ")}`,
      command: process.execPath,
      args: [playwright, ...install],
    },
  },
  { name: "browser tests", run: script("test:e2e:check") },
];

function runStep(
  command: string,
  args: string[],
): Promise<{ status: number | null; tail: string }> {
  return new Promise((done, fail) => {
    // npm is a .cmd on Windows, which only a shell runs.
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
for (const [index, { name, run }] of steps.entries()) {
  const step = `${String(index + 1)}/${String(steps.length)} ${name}`;
  console.log(`\n===== check ${step}: ${run.shown} =====`);
  const stepStarted = Date.now();
  const { status, tail } = await runStep(run.command, run.args);
  const seconds = Math.round((Date.now() - stepStarted) / 1000);
  if (status !== 0) {
    console.log(
      `\n===== check ${step} FAILED (exit ${String(status)}, ${String(seconds)} s); its last lines =====`,
    );
    console.log(tail);
    console.log(`\nCheck failed at step ${step}. Run it alone: ${run.shown}`);
    process.exit(1);
  }
  console.log(`===== check ${step} passed (${String(seconds)} s) =====`);
}
console.log(
  `\nCheck passed: ${steps.map(({ name }) => name).join(", ")} (${String(Math.round((Date.now() - started) / 1000))} s).`,
);
