// Reads a counts file as the default branch has it, at today's paths, and the renames since the
// merge base, so that no commit can raise a count and a rename fails nothing.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Counts, lowest, moveAll, parseCounts } from "./counts.ts";
import { failure, repoRoot, run } from "./process.ts";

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
async function git(root: string, args: string[], index?: string): Promise<string> {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^git_/iu.test(name)),
  );
  if (index !== undefined) env["GIT_INDEX_FILE"] = index;
  const output = await run("git", args, { cwd: root, env });
  if (output.status !== 0) throw failure(`git ${args.join(" ")}`, output);
  return output.stdout;
}

const lines = (text: string) => text.split("\n").filter((line) => line !== "");

/** The files on disk as a git tree, committed or not, leaving the real index alone. */
async function diskTree(root: string): Promise<string> {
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

async function countsAt(root: string, commit: string, file: string): Promise<Counts | undefined> {
  if ((await git(root, ["ls-tree", commit, "--", file])) === "") return undefined;
  const json = await git(root, ["show", `${commit}:${file}`]);
  return parseCounts(json, `${file} at ${commit.slice(0, 12)}`);
}

/**
 * `file` is the counts file's path from the root. Throws, with the command that fixes it, when
 * the default branch can't be read.
 */
export async function readBaseline(file: string, root = repoRoot): Promise<Baseline> {
  if ((await git(root, ["rev-parse", "--is-shallow-repository"])).trim() !== "false") {
    throw new Error(
      `this clone is shallow, so ${defaultBranch} can't be compared. Run: git fetch --unshallow origin`,
    );
  }
  const main = (
    await git(root, ["for-each-ref", "--format=%(objectname)", `refs/remotes/${defaultBranch}`])
  ).trim();
  if (main === "") {
    throw new Error(`${defaultBranch} is missing. Run: git fetch origin main`);
  }
  const head = (await git(root, ["rev-parse", "HEAD"])).trim();
  const bases = lines(await git(root, ["merge-base", "--all", head, main]));
  const [base] = bases;
  if (base === undefined || bases.length > 1) {
    throw new Error(
      `this branch and ${defaultBranch} don't share one merge base. Run: git merge ${defaultBranch}`,
    );
  }

  const renamed = await renames(root, base, await diskTree(root));
  let limits = await countsAt(root, main, file);
  if (limits !== undefined && base !== main) {
    // Through the merge base, so that the default branch's renames are undone first.
    const toBase = new Map([...(await renames(root, base, main))].map(([old, now]) => [now, old]));
    limits = moveAll(limits, toBase);
  }
  // On the default branch itself, its first parent shows a raise pushed straight to it.
  const [, parent] = (await git(root, ["rev-list", "--parents", "-1", main])).trim().split(" ");
  if (limits !== undefined && head === main && parent !== undefined) {
    const before = await countsAt(root, parent, file);
    if (before !== undefined) {
      limits = lowest(limits, moveAll(before, await renames(root, parent, main)));
    }
  }
  if (limits !== undefined) limits = moveAll(limits, renamed);
  return { limits, renames: renamed, behind: base !== main };
}
