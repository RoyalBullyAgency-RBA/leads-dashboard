// Reads a counts file as the default branch has it, at today's paths, and the renames since the
// merge base, so that no commit can raise a count and a rename fails nothing.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Counts, lowest, moveAll, parseCounts } from "./counts.ts";
import { type Output, failure, repoRoot, run } from "./process.ts";

export const defaultBranch = "origin/main";

export type Baseline = {
  /** The default branch's counts at today's paths, or undefined where it has no counts file. */
  limits: Counts | undefined;
  /** Old path to new path, from the merge base to the files on disk, committed or not. */
  renames: Map<string, string>;
  /** The default branch has commits this branch hasn't merged, so its counts may be lower. */
  behind: boolean;
};

/** Without the GIT_ variables, which can point git at another repo. */
function runGit(root: string, args: string[], index?: string): Promise<Output> {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^git_/iu.test(name)),
  );
  if (index !== undefined) env["GIT_INDEX_FILE"] = index;
  return run("git", args, { cwd: root, env });
}

async function git(root: string, args: string[], index?: string): Promise<string> {
  const output = await runGit(root, args, index);
  if (output.status !== 0) throw failure(`git ${args.join(" ")}`, output);
  return output.stdout;
}

const lines = (text: string) => text.split("\n").filter((line) => line !== "");

/** Set by strict/run.ts, which reads the disk tree once for the checks it runs at the same time. */
export const diskTreeVariable = "STRICT_DISK_TREE";

/**
 * The files on disk as a git tree, committed or not, leaving the real index alone. Callers at the
 * same time share one read: two `git add` writing the same new object at once fail on Windows.
 */
const diskTrees = new Map<string, Promise<string>>();
export function diskTree(root: string): Promise<string> {
  const given = process.env[diskTreeVariable];
  if (given !== undefined && given !== "" && root === repoRoot) return Promise.resolve(given);
  const reading = diskTrees.get(root);
  if (reading !== undefined) return reading;
  const tree = writeDiskTree(root).finally(() => diskTrees.delete(root));
  diskTrees.set(root, tree);
  return tree;
}

async function writeDiskTree(root: string): Promise<string> {
  const directory = mkdtempSync(join(tmpdir(), "strict-"));
  const index = join(directory, "index");
  try {
    await git(root, ["read-tree", "HEAD"], index);
    await git(root, ["add", "--all"], index);
    return (await git(root, ["write-tree"], index)).trim();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

async function renames(root: string, from: string, to: string): Promise<Map<string, string>> {
  const output = await git(root, [
    ...["diff-tree", "-r", "-z", "--name-status", "--diff-filter=R", "--find-renames=50%", "-l0"],
    ...[from, to],
  ]);
  const fields = output.split("\0");
  const found = new Map<string, string>();
  for (let index = 0; index + 2 < fields.length; index += 3) {
    const before = fields[index + 1];
    const after = fields[index + 2];
    if (before !== undefined && after !== undefined) found.set(before, after);
  }
  return found;
}

type Parse = (text: string, source: string) => Counts;

async function countsAt(
  root: string,
  commit: string,
  file: string,
  parse: Parse,
): Promise<Counts | undefined> {
  const output = await runGit(root, ["show", `${commit}:${file}`]);
  if (output.status !== 0) {
    // Only a missing file means no counts; anything else is a failure to read them.
    if ((await git(root, ["ls-tree", commit, "--", file])) === "") return undefined;
    throw failure(`git show ${commit}:${file}`, output);
  }
  return parse(output.stdout, `${file} at ${commit.slice(0, 12)}`);
}

/** The default branch's counts at the merge base's paths. */
async function mainCounts(root: string, main: string, base: string, file: string, parse: Parse) {
  // Through the merge base, so that the default branch's renames are undone first.
  const [limits, renamed] = await all([
    countsAt(root, main, file, parse),
    base === main ? Promise.resolve(new Map<string, string>()) : renames(root, base, main),
  ]);
  if (limits === undefined) return undefined;
  return moveAll(limits, new Map([...renamed].map(([old, now]) => [now, old])));
}

/** The counts a raise pushed straight to the default branch is measured against. */
async function parentCounts(
  root: string,
  parent: string,
  main: string,
  file: string,
  parse: Parse,
) {
  const [before, renamed] = await all([
    countsAt(root, parent, file, parse),
    renames(root, parent, main),
  ]);
  return before === undefined ? undefined : moveAll(before, renamed);
}

/** Like Promise.all, but waits for every git process to end before it throws. */
async function all<T extends readonly unknown[]>(
  promises: T,
): Promise<{ -readonly [K in keyof T]: Awaited<T[K]> }> {
  await Promise.allSettled(promises);
  return Promise.all(promises);
}

/** HEAD, the default branch with its first parent, and the one merge base between them. */
async function commits(root: string) {
  const [state, ref] = await all([
    git(root, ["rev-parse", "--is-shallow-repository", "HEAD"]),
    git(root, [
      "for-each-ref",
      "--format=%(objectname) %(parent)",
      `refs/remotes/${defaultBranch}`,
    ]),
  ]);
  const [shallow, head = ""] = lines(state);
  if (shallow !== "false") {
    throw new Error(
      `this clone is shallow, so ${defaultBranch} can't be compared. Run: git fetch --unshallow origin`,
    );
  }
  const [main = "", parent] = ref.trim().split(" ");
  if (main === "") {
    throw new Error(`${defaultBranch} is missing. Run: git fetch origin main`);
  }
  const bases = lines(await git(root, ["merge-base", "--all", head, main]));
  const [base] = bases;
  if (base === undefined || bases.length > 1) {
    throw new Error(
      `this branch and ${defaultBranch} don't share one merge base. Run: git merge ${defaultBranch}`,
    );
  }
  return { head, main, parent, base };
}

/**
 * `file` is the counts file's path from the root, and `parse` reads its counts. Throws, with the
 * command that fixes it, when the default branch can't be read.
 */
export async function readBaseline(
  file: string,
  root = repoRoot,
  parse: Parse = parseCounts,
): Promise<Baseline> {
  // A git process can take a tenth of a second on Windows, so independent ones run together.
  const [{ head, main, parent, base }, tree] = await all([commits(root), diskTree(root)]);
  const [renamed, fromMain, fromParent] = await all([
    renames(root, base, tree),
    mainCounts(root, main, base, file, parse),
    // On the default branch itself, its first parent shows a raise pushed straight to it.
    head === main && parent !== undefined
      ? parentCounts(root, parent, main, file, parse)
      : Promise.resolve(undefined),
  ]);
  let limits = fromMain;
  if (limits !== undefined && fromParent !== undefined) limits = lowest(limits, fromParent);
  if (limits !== undefined) limits = moveAll(limits, renamed);
  return { limits, renames: renamed, behind: base !== main };
}
