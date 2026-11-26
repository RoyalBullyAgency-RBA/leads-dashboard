// Which check steps already passed, keyed by everything they read, so `npm run check` skips them.
// The record is in git's common directory, so every worktree of a clone, and the CI runner's
// reused clone, shares it.
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { diskTree } from "./default-branch.ts";
import { failure, repoRoot, run } from "./process.ts";

/** The environment the steps read. */
const environmentInputs = /^(VITE_|CI$|SCREENS$)/u;

/**
 * The step's command, the files on disk as git sees them, `.env` files, the Node and OS, and
 * `extra`, such as the default branch's commit for the checks that compare against it.
 */
export async function inputsKey(
  command: string[],
  extra: string[] = [],
  root = repoRoot,
): Promise<string> {
  const hash = createHash("sha256");
  const add = (...parts: string[]) => {
    for (const part of parts) hash.update(`${part}\0`);
  };
  add("command", ...command, "tree", await diskTree(root));
  // Vite also reads ignored ones, such as `.env.local`.
  const envFiles = readdirSync(root).filter((name) => name.startsWith(".env"));
  for (const file of envFiles.sort()) add("file", file, readFileSync(join(root, file), "utf8"));
  for (const [name, value] of Object.entries(process.env).sort(([a], [b]) => a.localeCompare(b))) {
    if (environmentInputs.test(name)) add("env", name, value ?? "");
  }
  add("node", process.version, process.platform, process.arch, "extra", ...extra);
  return hash.digest("hex");
}

async function recordDirectory(root: string): Promise<string> {
  const output = await run("git", ["rev-parse", "--git-common-dir"], { cwd: root });
  if (output.status !== 0) throw failure("git rev-parse --git-common-dir", output);
  return join(resolve(root, output.stdout.trim()), "check-passed");
}

export async function passedBefore(key: string, root = repoRoot): Promise<boolean> {
  return existsSync(join(await recordDirectory(root), key));
}

export async function recordPassed(key: string, root = repoRoot): Promise<void> {
  const directory = await recordDirectory(root);
  mkdirSync(directory, { recursive: true });
  // Written aside and renamed, so a checkout reading at the same time never sees half a record.
  const temporary = join(directory, `${key}.${String(process.pid)}.tmp`);
  writeFileSync(temporary, `${new Date().toISOString()}\n`);
  renameSync(temporary, join(directory, key));
}
