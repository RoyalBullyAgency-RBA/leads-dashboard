// The parts of `npm run check`, in the order they run, and what each one's key is made of.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { defaultBranch } from "./default-branch.ts";
import { denoVersion } from "./deno-version.ts";
import type { Command, ReusedPart } from "./passes.ts";
import { repoRoot } from "./process.ts";

/** A part that runs every time, as what it reads is outside the repo. */
type AlwaysRunPart = { name: string; run: Command; reused: false };
export type Part = AlwaysRunPart | (ReusedPart & { reused: true });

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

const everyFile = () => true;
const nothingElse = (): string[] => [];

/**
 * Files in strict/ that no strict-tooling test imports or reads: the counts and known-violations
 * files, and the scripts and config only the strict checks run. strict/passes.test.ts fails if a
 * test comes to import one.
 */
export const strictTestsNeverRead = new Set([
  "strict/check.ts",
  "strict/deno-counts.json",
  "strict/deno.json",
  "strict/dependency-cruiser-known.json",
  "strict/eslint.ts",
  "strict/knip-counts.json",
  "strict/knip.config.ts",
  "strict/lint.ts",
  "strict/no-suppressions.ts",
  "strict/plugin.ts",
  "strict/prune.ts",
  "strict/run.ts",
  "strict/tsc-counts.json",
  "strict/tsconfig.dependency-cruiser.json",
  "strict/warnings-as-errors.ts",
]);

export const strictToolingTests: Part = {
  name: "strict-tooling tests",
  run: script("test:strict"),
  reused: true,
  reads: (path) =>
    (path.startsWith("strict/") && !strictTestsNeverRead.has(path)) ||
    path === "vitest.every-test-runs.ts" ||
    path === "vitest.every-test-runs.runner.ts",
  extra: nothingElse,
};

// GitHub's Linux runners lack Chromium's system libraries and allow installing them.
const withDeps =
  process.env["RUNNER_ENVIRONMENT"] === "github-hosted" && process.platform === "linux";
const playwright = join(repoRoot, "node_modules", "@playwright", "test", "cli.js");
const chromium = ["install", ...(withDeps ? ["--with-deps"] : []), "chromium"];

export const parts: Part[] = [
  {
    name: "install",
    run: {
      shown: "bun install --frozen-lockfile",
      command: "bun",
      args: ["install", "--frozen-lockfile"],
    },
    reused: false,
  },
  {
    name: "strict",
    run: script("strict"),
    reused: true,
    reads: everyFile,
    // The counts are compared against the default branch, through this commit's history. Deno is
    // run through Bun at a pinned version, so the pin is its version.
    extra: () => [
      `deno ${denoVersion}`,
      gitCommit("HEAD"),
      gitCommit(`refs/remotes/${defaultBranch}`),
    ],
  },
  strictToolingTests,
  {
    name: "migrations",
    run: script("check:migrations"),
    reused: true,
    reads: everyFile,
    extra: nothingElse,
  },
  {
    name: "build",
    run: script("build"),
    reused: true,
    reads: everyFile,
    extra: nothingElse,
  },
  {
    name: "unit tests",
    run: script("test:check"),
    reused: true,
    reads: everyFile,
    // Outside CI, the Docker suite is skipped when Docker isn't running.
    extra: () => [`docker ${String(spawnSync("docker", ["info"]).status === 0)}`],
  },
  {
    name: "install Chromium",
    run: {
      shown: `playwright ${chromium.join(" ")}`,
      command: process.execPath,
      args: [playwright, ...chromium],
    },
    reused: false,
  },
  {
    name: "browser tests",
    run: script("test:e2e:check"),
    reused: true,
    reads: everyFile,
    extra: nothingElse,
  },
];
