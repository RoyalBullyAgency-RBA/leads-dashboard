// @vitest-environment node
// The record of passed check steps, in a temporary git repo.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { inputsKey, passedBefore, recordPassed } from "./passed.ts";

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
  root = mkdtempSync(join(tmpdir(), "check-passed-"));
  git("init", "-q", "--template=");
  writeFileSync(join(root, ".gitignore"), ".env.local\n");
  writeFileSync(join(root, "a.ts"), "export const a = 1;\n");
  git("add", "--all");
  git("commit", "-q", "-m", "files");
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

test(
  "a key changes with any input, and a recorded one has passed",
  { timeout: 30_000 },
  async () => {
    const key = () => inputsKey(["npm run build"], [], root);
    const first = await key();
    expect(await key()).toBe(first);
    expect(await inputsKey(["npm run test"], [], root)).not.toBe(first);
    expect(await inputsKey(["npm run build"], ["main moved"], root)).not.toBe(first);

    // Uncommitted, untracked and ignored-but-read files all count.
    writeFileSync(join(root, "a.ts"), "export const a = 2;\n");
    const edited = await key();
    writeFileSync(join(root, "b.ts"), "export const b = 1;\n");
    const added = await key();
    writeFileSync(join(root, ".env.local"), "VITE_X=1\n");
    const local = await key();
    expect(new Set([first, edited, added, local]).size).toBe(4);

    expect(await passedBefore(local, root)).toBe(false);
    await recordPassed(local, root);
    expect(await passedBefore(local, root)).toBe(true);
    expect(await passedBefore(added, root)).toBe(false);
  },
);
