// @vitest-environment node
// Publishing screenshots from a checkout to a local origin that stands in for GitHub.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { githubRepo, publishProof } from "./publish-proof.ts";

const GITHUB_URL = "https://github.com/acme/app.git";
let root = "";
let checkout = "";

function git(cwd: string, ...args: string[]): string {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^git_/iu.test(name)),
  );
  const { status, stdout, stderr } = spawnSync("git", args, { cwd, env, encoding: "utf8" });
  if (status !== 0) throw new Error(stderr);
  return stdout.trim();
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "proof-test-"));
  const origin = join(root, "origin.git");
  checkout = join(root, "checkout");
  git(root, "init", "-q", "--bare", "--template=", origin);
  git(root, "init", "-q", "--template=", "-b", "main", checkout);
  git(checkout, "config", "user.name", "test");
  git(checkout, "config", "user.email", "test@example.com");
  git(checkout, "remote", "add", "origin", GITHUB_URL);
  git(checkout, "config", `url.${origin.replaceAll("\\", "/")}.insteadOf`, GITHUB_URL);
  writeFileSync(join(checkout, "app.ts"), "export const app = 1;\n");
  git(checkout, "add", "app.ts");
  git(checkout, "commit", "-q", "-m", "app");
  git(checkout, "push", "-q", "origin", "main");
  mkdirSync(join(checkout, "shots", "174"), { recursive: true });
  writeFileSync(join(checkout, "shots", "174", "1-leads.png"), "first image");
  writeFileSync(join(checkout, "shots", "notes.txt"), "not an image");
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

const originGit = (...args: string[]) => git(root, "--git-dir", join(root, "origin.git"), ...args);

test("the first publish starts proof as an orphan and leaves the checkout as it was", () => {
  const head = git(checkout, "rev-parse", "HEAD");
  const status = git(checkout, "status", "--porcelain");

  const { commit, markdown } = publishProof(checkout, ["shots"]);

  expect(originGit("rev-parse", "proof")).toBe(commit);
  expect(originGit("rev-list", "--parents", "-n", "1", commit)).toBe(commit);
  expect(originGit("ls-tree", "-r", "--name-only", commit)).toBe("main/174/1-leads.png");
  expect(originGit("show", `${commit}:main/174/1-leads.png`)).toBe("first image");
  expect(markdown).toBe(
    `![174/1-leads.png](https://github.com/acme/app/blob/${commit}/main/174/1-leads.png?raw=true)`,
  );
  expect(git(checkout, "rev-parse", "HEAD")).toBe(head);
  expect(git(checkout, "branch", "--show-current")).toBe("main");
  expect(git(checkout, "status", "--porcelain")).toBe(status);
});

test("a later publish adds to proof, in a folder per branch", () => {
  const first = publishProof(checkout, ["shots"]).commit;
  git(checkout, "switch", "-q", "-c", "feature/x");
  writeFileSync(join(checkout, "after.png"), "second image");

  const { commit, markdown } = publishProof(checkout, ["after.png"]);

  expect(originGit("rev-list", "--parents", "-n", "1", commit)).toBe(`${commit} ${first}`);
  expect(originGit("ls-tree", "-r", "--name-only", commit).split("\n")).toEqual([
    "feature/x/after.png",
    "main/174/1-leads.png",
  ]);
  expect(markdown).toBe(
    `![after.png](https://github.com/acme/app/blob/${commit}/feature/x/after.png?raw=true)`,
  );
});

test("a file that isn't an image, or a folder with none, is refused before anything is pushed", () => {
  expect(() => publishProof(checkout, ["shots/notes.txt"])).toThrow("isn't an image");
  mkdirSync(join(checkout, "empty"));
  expect(() => publishProof(checkout, ["empty"])).toThrow("No images in empty");
  expect(originGit("branch", "--list", "proof")).toBe("");
});

test("the repo is read from GitHub's https and ssh addresses", () => {
  expect(githubRepo("https://github.com/RoyalBullyAgency-RBA/leads-dashboard.git")).toBe(
    "RoyalBullyAgency-RBA/leads-dashboard",
  );
  expect(githubRepo("git@github.com:RoyalBullyAgency-RBA/leads-dashboard")).toBe(
    "RoyalBullyAgency-RBA/leads-dashboard",
  );
  expect(() => githubRepo("https://gitlab.com/a/b.git")).toThrow("isn't a GitHub repo");
});
