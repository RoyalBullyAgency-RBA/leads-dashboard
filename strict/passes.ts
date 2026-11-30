// The check's passes on this machine, in ~/.cache/leads-dashboard/passes/, shared by every
// worktree and the CI runner's clone. Each is a file named by a part's key: a hash of exactly what
// the part ran and read. Only the orchestrator's run (ORCHESTRATOR_TRUSTED=1) records one, and
// CHECK_FULL=1 reads none.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { failure, repoRoot, run } from "./process.ts";

export type Command = {
  shown: string;
  command: string;
  args: string[];
  /** Set for the command on top of the check's own environment. */
  env?: Record<string, string>;
};

/** A part of the check whose pass is reused while its key is the same. */
export type ReusedPart = {
  name: string;
  run: Command;
  /** The paths, from the root, it reads beyond the global inputs. */
  reads: (path: string) => boolean;
  /** What else it depends on in the repo at `root`, such as the commits it compares against. */
  extra: (root: string) => string[];
};

/** What a part reads, which is what keeps a file from being one no part claims. */
export type Claim = Pick<ReusedPart, "reads">;

/** Whether a path is under one of the directories or is one of the files. */
export const anyOf =
  (...paths: string[]) =>
  (path: string) =>
    paths.some((claimed) => (claimed.endsWith("/") ? path.startsWith(claimed) : path === claimed));

/** Paths every part reads, such as the lockfile, the toolchain's config and the check itself. */
const globalInputs = new Set([
  ".gitattributes",
  ".github/workflows/check.yml",
  ".gitignore",
  ".orchestrator.json",
  "bun.lock",
  "bunfig.toml",
  "eslint.config.js",
  "package.json",
  "playwright.config.ts",
  "vite.config.ts",
  "vitest.config.ts",
  "strict/browser-specs.ts",
  "strict/check-all.ts",
  "strict/default-branch.ts",
  "strict/deno-version.ts",
  "strict/parts.ts",
  "strict/passes.ts",
  "strict/process.ts",
  "strict/run-parts.ts",
]);
const isGlobalInput = (path: string) =>
  globalInputs.has(path) || /^(tsconfig[^/]*\.json|\.env[^/]*)$/u.test(path);

/** Tracked files no part of the check reads, so editing one runs nothing again. */
const affectsNoCheck = (path: string) =>
  /^(docs|\.lovable|\.scratch)\//u.test(path) ||
  /^[^/]+\.md$/u.test(path) ||
  path === ".github/dependabot.yml" ||
  path === ".github/workflows/dependabot-automerge.yml" ||
  // shadcn's config, read only by its CLI when adding a component.
  path === "components.json";

/** The environment the parts read. */
const environmentInputs = /^(VITE_|CI$|SCREENS$)/u;

/** Without the GIT_ variables, which can point git at another repo. */
function gitEnvironment(): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^git_/iu.test(name)));
}

export async function git(root: string, args: string[], env = gitEnvironment()): Promise<string> {
  const output = await run("git", args, { cwd: root, env });
  if (output.status !== 0) throw failure(`git ${args.join(" ")}`, output);
  return output.stdout;
}

export type RepoFile = { path: string; entry: string };

/**
 * Each file on disk git has or would add, with the mode and object ID git would store for it, so
 * CRLF and LF copies of one file have one ID. Added to a copy of the index, leaving the real one
 * alone; the copy's file times let git rehash only the files that changed. The copy keeps the real
 * index's second, or an earlier time: git rehashes a file whose time isn't older than its index's, as an edit in the
 * second the index was written may leave its size and time unchanged, and a copy timed now would
 * make git trust that stale entry.
 */
export async function objectIds(root: string): Promise<RepoFile[]> {
  const directory = mkdtempSync(join(tmpdir(), "check-index-"));
  try {
    const index = join(directory, "index");
    const realIndex = resolve(root, (await git(root, ["rev-parse", "--git-path", "index"])).trim());
    if (existsSync(realIndex)) {
      copyFileSync(realIndex, index);
      // Down to its whole second: Node's times round to the millisecond, which may carry them later.
      const second = Math.floor(statSync(realIndex).mtimeMs / 1000);
      utimesSync(index, second, second);
    }
    const env = { ...gitEnvironment(), GIT_INDEX_FILE: index };
    await git(root, ["-c", "core.safecrlf=false", "add", "--all"], env);
    const staged = await git(root, ["ls-files", "--stage", "-z"], env);
    return staged
      .split("\0")
      .filter((entry) => entry !== "")
      .map((entry) => {
        const [modeAndId = "", path = ""] = entry.split("\t");
        return { path, entry: `${modeAndId}\t${path}` };
      });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const versions = new Map<string, string>();
/** The first line of `<tool> --version`, read once. */
function version(tool: string): string {
  const known = versions.get(tool);
  if (known !== undefined) return known;
  // Bun may be a .cmd file on Windows, which only a shell runs.
  const output = spawnSync(`${tool} --version`, { encoding: "utf8", shell: true });
  if (output.status !== 0) throw new Error(`${tool} --version failed: ${output.stderr.trim()}`);
  const found = `${tool} ${output.stdout.trim().split(/\r?\n/u)[0] ?? ""}`;
  versions.set(tool, found);
  return found;
}

/**
 * The part's name and command, the mode and object ID of each path it reads and of every global
 * input, or of every file while one is neither claimed by a part nor on the affects-no-check list,
 * Node, Bun and Git,
 * the platform, `.env` files and the environment the parts read, and its `extra`. `everyPart` is
 * every part whose claims count.
 */
export async function partKey(
  part: ReusedPart,
  everyPart: readonly Claim[],
  root = repoRoot,
): Promise<string> {
  return keyFrom(part, everyPart, await objectIds(root), root);
}

/** The files no part claims. While one is there, every part's key covers every file (`keyFrom`). */
export function unclaimedPaths(everyPart: readonly Claim[], files: readonly RepoFile[]): string[] {
  return files
    .map(({ path }) => path)
    .filter(
      (path) =>
        !isGlobalInput(path) &&
        !affectsNoCheck(path) &&
        !everyPart.some(({ reads }) => reads(path)),
    );
}

/** The key of `partKey`, from the files `objectIds` read, so many parts can share one read. */
export function keyFrom(
  part: ReusedPart,
  everyPart: readonly Claim[],
  files: readonly RepoFile[],
  root = repoRoot,
): string {
  const hash = createHash("sha256");
  const add = (...fields: string[]) => {
    for (const field of fields) hash.update(`${field}\0`);
  };
  add("part", part.name, "command", part.run.shown, ...part.run.args);
  // A file no part claims may be read by any of them, so while one is there every part reads all.
  const readsAll = unclaimedPaths(everyPart, files).length > 0;
  for (const { path, entry } of files) {
    if (readsAll || isGlobalInput(path) || part.reads(path)) add("file", entry);
  }
  add(`node ${process.version}`, version("bun"), version("git"));
  add("platform", process.platform, process.arch);
  // Vite also reads ignored ones, such as `.env.local`.
  const envFiles = readdirSync(root).filter((name) => name.startsWith(".env"));
  for (const file of envFiles.sort()) add("env file", file, readFileSync(join(root, file), "utf8"));
  for (const [name, value] of Object.entries(process.env).sort(([a], [b]) => a.localeCompare(b))) {
    if (environmentInputs.test(name)) add("env", name, value ?? "");
  }
  add("extra", ...part.extra(root));
  return hash.digest("hex");
}

/** Only the orchestrator's run of the check records passes. */
export const trusted = () => process.env["ORCHESTRATOR_TRUSTED"] === "1";

/** The full check reuses nothing. */
export const full = () => process.env["CHECK_FULL"] === "1";

const passesDirectory = () => join(homedir(), ".cache", "leads-dashboard", "passes");

export function hasPass(key: string): boolean {
  return !full() && existsSync(join(passesDirectory(), key));
}

/** Records the pass if this run is trusted, and says whether it did. */
export function recordPass(key: string): boolean {
  if (!trusted()) return false;
  const directory = passesDirectory();
  mkdirSync(directory, { recursive: true });
  // Written aside and renamed, so a checkout reading at the same time never sees half a pass.
  const temporary = join(directory, `.${key}.${String(process.pid)}.tmp`);
  writeFileSync(temporary, `${new Date().toISOString()}\n`);
  renameSync(temporary, join(directory, key));
  return true;
}
