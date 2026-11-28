// The parts of `npm run check`, in the order they run, and what each one's key is made of.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { browserTestsClaim, specFiles } from "./browser-specs.ts";
import { defaultBranch } from "./default-branch.ts";
import { denoVersion } from "./deno-version.ts";
import { type Command, type ReusedPart, anyOf } from "./passes.ts";
import { repoRoot } from "./process.ts";

/** A part that runs every time, as what it reads is outside the repo. */
type AlwaysRunPart = { kind: "always"; name: string; run: Command };
/**
 * The browser tests: a part per spec, keyed by strict/browser-specs.ts, those without a pass run
 * together in one Playwright run with one dev server.
 */
type BrowserSpecsPart = {
  kind: "per spec";
  name: string;
  run: Command;
  claims: ReusedPart["reads"];
};
export type Part = AlwaysRunPart | (ReusedPart & { kind: "reused" }) | BrowserSpecsPart;

/** npm when run by npm, otherwise whichever package manager ran this. */
function script(name: string): Command {
  const runner = process.env["npm_execpath"];
  const shown = `npm run ${name}`;
  if (runner?.endsWith(".js") === true) {
    return { shown, command: process.execPath, args: [runner, "run", name] };
  }
  return { shown, command: runner ?? "npm", args: ["run", name] };
}

function gitOutput(root: string, args: string[]): string {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^git_/iu.test(name)),
  );
  return spawnSync("git", args, { cwd: root, env, encoding: "utf8" }).stdout.trim();
}

const gitCommit = (root: string, ref: string) =>
  gitOutput(root, ["rev-parse", "--verify", "--quiet", ref]);

/**
 * The commits strict/default-branch.ts compares the counts against: the default branch, the merge
 * base with it, and on the default branch itself its first parent. Never HEAD's own commit, so a
 * new commit that leaves both alone keeps the key.
 */
function comparedCommits(root: string): string[] {
  const main = gitCommit(root, `refs/remotes/${defaultBranch}`);
  if (main === "") return [`no ${defaultBranch}`];
  const bases = gitOutput(root, ["merge-base", "--all", "HEAD", main]).split(/\s+/u);
  const onMain = gitCommit(root, "HEAD") === main;
  return [
    `${defaultBranch} ${main}`,
    `merge base ${bases.join(" ")}`,
    onMain ? `first parent ${gitCommit(root, `${main}^`)}` : `not on ${defaultBranch}`,
  ];
}

const nothingElse = (): string[] => [];

let dockerRunning: boolean | undefined;
const docker = () => (dockerRunning ??= spawnSync("docker", ["info"]).status === 0);

/**
 * Files in strict/ that no strict-tooling test imports or reads: the counts and known-violations
 * files, and the scripts and config only the strict checks run. strict/passes.test.ts fails if a
 * test comes to import one.
 */
export const strictTestsNeverRead = new Set([
  "strict/check-job.ts",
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
  kind: "reused",
  reads: (path) =>
    (path.startsWith("strict/") && !strictTestsNeverRead.has(path)) ||
    anyOf(
      ...["vitest.every-test-runs.ts", "vitest.every-test-runs.runner.ts"],
      ...["e2e/spec-map.ts", "e2e/spec-runs.ts", "e2e/spec-projects.ts"],
      ".github/workflows/check.yml",
    )(path),
  // A test checks every spec is in e2e/spec-map.ts, so a spec added or removed runs it again.
  extra: specFiles,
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
    kind: "always",
  },
  {
    name: "strict",
    run: script("strict"),
    kind: "reused",
    // ESLint with Prettier, tsc, knip and dependency-cruiser on the code, and Deno on the edge
    // functions with their generated types. ESLint lints every source file outside .scratch/, in
    // whichever directory.
    reads: (path) =>
      anyOf(
        ...["src/", "e2e/", "scripts/", "strict/", "drizzle/", "supabase/functions/", "generated/"],
        ...[".prettierrc", ".prettierignore", "eslint-suppressions.json"],
      )(path) ||
      (/\.[cm]?[jt]sx?$/u.test(path) && !path.startsWith(".scratch/")),
    // Deno is run through Bun at a pinned version, so the pin is its version.
    extra: (root) => [`deno ${denoVersion}`, ...comparedCommits(root)],
  },
  strictToolingTests,
  {
    name: "migrations",
    run: script("check:migrations"),
    kind: "reused",
    reads: anyOf("scripts/check-migrations.mjs", "supabase/migrations/"),
    extra: nothingElse,
  },
  {
    name: "build",
    run: script("build"),
    kind: "reused",
    reads: anyOf("src/", "public/"),
    extra: nothingElse,
  },
  {
    name: "unit tests",
    run: script("test:check"),
    kind: "reused",
    // The app's tests, and the scripts', edge functions', migrations' and relay's. One lints
    // snippets as if they were in e2e/, with Prettier and the types of e2e's helpers.
    reads: (path) =>
      anyOf(
        ...["src/", "scripts/", "supabase/", "relay/", ".prettierrc", ".prettierignore"],
        ...["vitest.every-test-runs.ts", "vitest.every-test-runs.runner.ts"],
      )(path) || /^e2e\/[^/]+(?<!\.spec)\.ts$/u.test(path),
    // Outside CI, the Docker suite is skipped when Docker isn't running.
    extra: () => [`docker ${String(docker())}`],
  },
  {
    name: "install Chromium",
    run: {
      shown: `playwright ${chromium.join(" ")}`,
      command: process.execPath,
      args: [playwright, ...chromium],
    },
    kind: "always",
  },
  {
    name: "browser tests",
    run: script("test:e2e:check"),
    kind: "per spec",
    claims: browserTestsClaim,
  },
];
