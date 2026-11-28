// @vitest-environment node
// The files the strict checks read, in a temporary git repo.
import { spawnSync } from "node:child_process";
import { mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { repoFiles } from "./process.ts";

let root = "";

function git(...args: string[]): void {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^git_/iu.test(name)),
  );
  const identity = ["-c", "user.name=test", "-c", "user.email=test@example.com"];
  const { status, stderr } = spawnSync("git", [...identity, ...args], { cwd: root, env });
  if (status !== 0) throw new Error(String(stderr));
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "strict-files-"));
  git("init", "-q", "--template=");
  writeFileSync(join(root, "old.ts"), "export const a = 1;\n");
  writeFileSync(join(root, "kept.ts"), "export const b = 2;\n");
  git("add", "--all");
  git("commit", "-q", "-m", "files");
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

test("a file moved without git is listed at its new path only", { timeout: 15_000 }, async () => {
  renameSync(join(root, "old.ts"), join(root, "new.ts"));
  expect((await repoFiles(root)).sort()).toEqual(["kept.ts", "new.ts"]);
  git("add", "--all");
  expect((await repoFiles(root)).sort()).toEqual(["kept.ts", "new.ts"]);
});
