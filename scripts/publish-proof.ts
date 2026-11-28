// Commits screenshots to the orphan branch `proof` on origin with git's plumbing, through an index
// of its own, so the checkout's branch, index and files stay as they are.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join, relative, resolve } from "node:path";

const PROOF_BRANCH = "proof";
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp"]);
/** Another push to `proof` between our fetch and push is retried on top of it, this many times. */
const PUSH_ATTEMPTS = 3;

type Image = { file: string; name: string };
export type Published = { commit: string; markdown: string };

/** Without the GIT_ variables, which can point git at another repo or index. */
function gitEnv(index?: string): NodeJS.ProcessEnv {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^git_/iu.test(name)),
  );
  if (index !== undefined) env["GIT_INDEX_FILE"] = index;
  return env;
}

function git(cwd: string, args: string[], index?: string): string {
  const env = gitEnv(index);
  const result = spawnSync("git", args, { cwd, env, encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(
      `git ${args.join(" ")} exited with ${String(result.status)}:\n${result.stderr}`,
    );
  }
  return result.stdout.trim();
}

/** Each image a path names, with its path inside a folder named, or its own name. */
function images(cwd: string, paths: string[]): Image[] {
  const found: Image[] = [];
  for (const path of paths) {
    const full = resolve(cwd, path);
    if (!statSync(full).isDirectory()) {
      if (!IMAGE_EXTENSIONS.has(extname(full).toLowerCase())) {
        throw new Error(`${path} isn't an image (${[...IMAGE_EXTENSIONS].join(", ")}).`);
      }
      found.push({ file: full, name: basename(full) });
      continue;
    }
    for (const entry of readdirSync(full, { recursive: true, withFileTypes: true })) {
      const file = join(entry.parentPath, entry.name);
      if (entry.isFile() && IMAGE_EXTENSIONS.has(extname(file).toLowerCase())) {
        found.push({ file, name: relative(full, file).replaceAll("\\", "/") });
      }
    }
  }
  if (found.length === 0) throw new Error(`No images in ${paths.join(", ")}.`);
  return found;
}

/** owner/repo of a GitHub remote, from its https or ssh address. */
export function githubRepo(remoteUrl: string): string {
  const match = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/u.exec(remoteUrl);
  if (match?.[1] === undefined) throw new Error(`origin isn't a GitHub repo: ${remoteUrl}`);
  return match[1];
}

/** The branch checked out, or the commit when detached, so each one's screenshots stay apart. */
function folderOf(cwd: string): string {
  const branch = git(cwd, ["branch", "--show-current"]);
  return branch === "" ? git(cwd, ["rev-parse", "--short", "HEAD"]) : branch;
}

/** origin's `proof`, fetched, or undefined before its first push. */
function remoteProof(cwd: string): string | undefined {
  const [tip] = git(cwd, ["ls-remote", "--heads", "origin", PROOF_BRANCH]).split(/\s/u);
  if (tip === undefined || tip === "") return undefined;
  const ref = `refs/heads/${PROOF_BRANCH}`;
  git(cwd, ["fetch", "--no-tags", "origin", `+${ref}:refs/remotes/origin/${PROOF_BRANCH}`]);
  return tip;
}

function commitOnto(cwd: string, parent: string | undefined, folder: string, shots: Image[]) {
  const directory = mkdtempSync(join(tmpdir(), "proof-"));
  const index = join(directory, "index");
  try {
    if (parent !== undefined) git(cwd, ["read-tree", parent], index);
    for (const shot of shots) {
      const blob = git(cwd, ["hash-object", "-w", "--", shot.file]);
      git(
        cwd,
        ["update-index", "--add", "--cacheinfo", `100644,${blob},${folder}/${shot.name}`],
        index,
      );
    }
    const tree = git(cwd, ["write-tree"], index);
    const head = git(cwd, ["rev-parse", "--short", "HEAD"]);
    const parents = parent === undefined ? [] : ["-p", parent];
    return git(cwd, ["commit-tree", tree, ...parents, "-m", `Screenshots of ${folder} at ${head}`]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function pushed(cwd: string, commit: string): boolean {
  const args = ["push", "--quiet", "origin", `${commit}:refs/heads/${PROOF_BRANCH}`];
  return spawnSync("git", args, { cwd, env: gitEnv(), stdio: "ignore" }).status === 0;
}

/**
 * Pushes the images named by `paths`, files or folders from `cwd`, and returns Markdown that shows
 * them.
 */
export function publishProof(cwd: string, paths: string[]): Published {
  const shots = images(cwd, paths);
  const folder = folderOf(cwd);
  const repo = githubRepo(git(cwd, ["config", "--get", "remote.origin.url"]));
  for (let attempt = 1; attempt <= PUSH_ATTEMPTS; attempt += 1) {
    const commit = commitOnto(cwd, remoteProof(cwd), folder, shots);
    if (!pushed(cwd, commit)) continue;
    const markdown = shots
      .map((shot) => {
        const path = encodeURI(`${folder}/${shot.name}`);
        return `![${shot.name}](https://github.com/${repo}/blob/${commit}/${path}?raw=true)`;
      })
      .join("\n");
    return { commit, markdown };
  }
  throw new Error(`git push to ${PROOF_BRANCH} failed ${String(PUSH_ATTEMPTS)} times.`);
}
