// Check the committed snapshot, including when a builder has uncommitted local fixes.
import { execFileSync, execSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** A path pattern as a regular expression: `**` crosses folders, `*` stays inside one. */
function pathPattern(glob) {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  const body = escaped.replace(/\*\*\/?|\*/g, (star) => (star === "*" ? "[^/]*" : ".*"));
  // Windows and macOS find a file however its name is cased, so a listed path means every casing of it.
  return new RegExp(`^${body}$`, "i");
}

/** The changed files that setup owns, by the repo's list: a ticket that changes one loosens a rule every ticket keeps. */
export function ownedChanges(files, owned) {
  const patterns = (owned ?? []).map(pathPattern);
  return files.filter((file) => patterns.some((pattern) => pattern.test(file)));
}

// Use the same ownership decision before spending CI time and during review.
// Count both sides of a rename. Allow only a complete, unmodified setup update
// from the integration branch, with no newer rules outstanding.
export function ticketChanges(git, feature, sha, integration, patterns) {
  const changed = (...refs) =>
    git(["diff", "--name-only", "-z", "--no-renames", ...refs])
      .split("\0")
      .filter(Boolean);
  const files = changed(feature + "..." + sha);
  let owned = ownedChanges(files, patterns);
  if (owned.length) {
    git(["fetch", "origin", integration]);
    const main = git(["rev-parse", "FETCH_HEAD"]);
    const merged = git(["merge-base", sha, main]);
    const incoming = ownedChanges(changed(feature + "..." + merged), patterns);
    const different = new Set(changed(merged, sha));
    const newer = ownedChanges(changed(merged, main), patterns);
    if (!newer.length && incoming.length && incoming.every((file) => !different.has(file))) {
      owned = owned.filter((file) => !incoming.includes(file));
    }
  }
  return { files, owned };
}

export function ticketCheck(git, sha, feature, integration) {
  if (!/^feature\/[1-9]\d*$/.test(feature) || !integration || integration.startsWith("-"))
    throw Error("Expected ticket base feature/<plan> and integration branch");
  git(["check-ref-format", "refs/heads/" + integration]);
  git(["fetch", "origin", "refs/heads/" + feature]);
  const base = git(["rev-parse", "FETCH_HEAD"]);
  const config = JSON.parse(git(["show", base + ":.orchestrator.json"]));
  if (!Array.isArray(config.owned) || !config.owned.length) throw Error("Missing Setup ownership");
  const { owned } = ticketChanges(git, base, sha, "refs/heads/" + integration, config.owned);
  if (owned.length)
    throw Error("Setup owns " + owned.join(", ") + ". Preserve these checks or report structure.");
  if (!config.check) throw Error("Missing feature check");
  return config.check;
}

/** @param {string} tree */
function repositoryCheck(tree) {
  /** @type {unknown} */
  const config = JSON.parse(readFileSync(join(tree, ".orchestrator.json"), "utf8"));
  if (typeof config !== "object" || config === null || !("check" in config)) {
    throw Error("Missing repository check");
  }
  return config.check;
}

/**
 * @param {string} cwd
 * @param {string | undefined} branch
 * @param {string} [trustedCheck]
 * @param {string[]} [bases]
 */
export function checkedPush(cwd, branch, trustedCheck, bases) {
  /** @param {...string} args */
  const git = (...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true, stdio: "pipe" }).trim();
  if (branch === undefined || branch === "" || branch.startsWith("-")) {
    throw Error("Expected a destination branch");
  }
  const ref = "refs/heads/" + branch;
  git("check-ref-format", ref);
  const sha = git("rev-parse", "--verify", "HEAD^{commit}");
  if (branch.startsWith("ticket/") && !bases) throw Error("Missing ticket bases");
  if (bases && branch.startsWith("ticket/"))
    trustedCheck = ticketCheck((args) => git(...args), sha, bases[0], bases[1]);
  const scratch = mkdtempSync(join(tmpdir(), "preflight-"));
  const tree = join(scratch, "src");
  try {
    git("worktree", "add", "--detach", tree, sha);
    try {
      const check = trustedCheck ?? repositoryCheck(tree);
      if (typeof check !== "string" || check.trim() === "") {
        throw Error("Missing repository check");
      }
      execSync(check, {
        cwd: tree,
        env: { ...process.env, CHECK_FULL: "1" },
        windowsHide: true,
        stdio: ["ignore", 2, 2],
      });
      git("-C", tree, "diff", "--exit-code", sha, "--");
    } finally {
      try {
        git("worktree", "remove", "--force", tree);
      } catch (error) {
        // Git may report a locked file after it has already unregistered the tree.
        const listed = git("worktree", "list", "--porcelain", "-z").split("\0");
        if (listed.includes("worktree " + tree.replaceAll("\\", "/"))) throw error;
        console.warn("Retrying cleanup of unregistered preflight tree", tree);
      }
    }
  } finally {
    // Windows can leave files behind after Git unregisters the temporary tree.
    // Only remove this invocation's private mkdtemp directory.
    try {
      rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (error) {
      console.warn("Could not finish preflight cleanup", scratch, error);
    }
  }
  if (git("rev-parse", "HEAD") !== sha) throw Error("HEAD changed during the check");
  git("push", "origin", sha + ":" + ref);
  return sha;
}

if (import.meta.main)
  console.log(checkedPush(process.cwd(), process.argv[2], undefined, process.argv.slice(3)));
