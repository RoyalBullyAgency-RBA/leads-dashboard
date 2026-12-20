// Check the committed snapshot, including when a builder has uncommitted local fixes.
import { execFileSync, execSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function repositoryCheck(tree: string) {
  const config: unknown = JSON.parse(readFileSync(join(tree, ".orchestrator.json"), "utf8"));
  if (typeof config !== "object" || config === null || !("check" in config)) {
    throw Error("Missing repository check");
  }
  return config.check;
}

function checkedPush(cwd: string, branch: string | undefined) {
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true, stdio: "pipe" }).trim();
  if (branch === undefined || branch === "" || branch.startsWith("-")) {
    throw Error("Expected a destination branch");
  }
  const ref = "refs/heads/" + branch;
  git("check-ref-format", ref);
  const sha = git("rev-parse", "--verify", "HEAD^{commit}");
  const scratch = mkdtempSync(join(tmpdir(), "preflight-"));
  const tree = join(scratch, "src");
  try {
    git("worktree", "add", "--detach", tree, sha);
    try {
      const check = repositoryCheck(tree);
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
      git("worktree", "remove", "--force", tree);
    }
  } finally {
    rmdirSync(scratch);
  }
  if (git("rev-parse", "HEAD") !== sha) throw Error("HEAD changed during the check");
  git("push", "origin", sha + ":" + ref);
  return sha;
}

console.log(checkedPush(process.cwd(), process.argv[2]));
