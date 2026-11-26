// @vitest-environment node
// Reads the default branch's counts in temporary git repos.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type Counts, carry, compare } from "./counts.ts";
import { readBaseline } from "./default-branch.ts";

const file = "eslint-suppressions.json";
const rule = "@typescript-eslint/no-explicit-any";
const created: string[] = [];

afterAll(() => {
  for (const directory of created) rmSync(directory, { recursive: true, force: true });
});

/** Text that git still pairs with itself after a line changes. */
const source = (name: string) =>
  Array.from(
    { length: 20 },
    (_, line) => `export const ${name}${String(line)} = ${String(line)};\n`,
  ).join("");

function git(root: string, ...args: string[]): string {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^git_/iu.test(name)),
  );
  const { status, stdout, stderr } = spawnSync(
    "git",
    [
      "-c",
      "core.autocrlf=false",
      "-c",
      "user.name=test",
      "-c",
      "user.email=test@example.com",
      ...args,
    ],
    { cwd: root, env, encoding: "utf8" },
  );
  if (status !== 0) throw new Error(stderr);
  return stdout;
}

function tempDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "strict-test-"));
  created.push(directory);
  return directory;
}

/**
 * Each test runs a dozen or more git processes, which are part of what it tests. With the whole
 * suite running on Windows these take up to 3 seconds, near vitest's default of 5.
 */
const gitTimeout = { timeout: 15_000 };

/** Every test starts from a copy of one repo, as git processes are slow on Windows. */
let template = "";

beforeAll(() => {
  template = tempDirectory();
  git(template, "init", "-q", "--template=", "-b", "main");
  write(template, "src/a.ts", source("a"));
  write(template, "src/c.ts", source("c"));
  commit(template);
});

function makeRepo(): string {
  const root = tempDirectory();
  cpSync(template, root, { recursive: true });
  return root;
}

function write(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

function record(root: string, files: Record<string, number>): void {
  const entries = Object.entries(files).map(([path, count]) => [path, { [rule]: { count } }]);
  write(root, file, JSON.stringify(Object.fromEntries(entries)));
}

function commit(root: string): void {
  git(root, "add", "--all");
  git(root, "commit", "-qm", "change");
}

/** As if HEAD were pushed to the default branch. */
const push = (root: string) => git(root, "update-ref", "refs/remotes/origin/main", "HEAD");

const counts = (files: Record<string, number>): Counts =>
  new Map(Object.entries(files).map(([path, count]) => [path, new Map([[rule, count]])]));

test("on the first landing the default branch allows anything", gitTimeout, async () => {
  const root = makeRepo();
  push(root);
  git(root, "switch", "-qc", "feature");
  record(root, { "src/a.ts": 5 });
  commit(root);
  expect((await readBaseline(file, root)).limits).toBeUndefined();
});

test(
  "a raise against the default branch is found, and the same counts pass",
  gitTimeout,
  async () => {
    const root = makeRepo();
    record(root, { "src/a.ts": 2 });
    commit(root);
    push(root);
    git(root, "switch", "-qc", "feature");
    const { limits } = await readBaseline(file, root);
    expect(limits).toEqual(counts({ "src/a.ts": 2 }));
    expect(compare(counts({ "src/a.ts": 2 }), counts({ "src/a.ts": 2 }), limits).raised).toEqual(
      [],
    );
    expect(
      compare(counts({ "src/a.ts": 3 }), counts({ "src/a.ts": 3 }), limits).raised,
    ).toHaveLength(1);
  },
);

test(
  "a rename, committed or not, moves the limits and the recorded counts",
  gitTimeout,
  async () => {
    const root = makeRepo();
    record(root, { "src/a.ts": 2 });
    commit(root);
    push(root);
    git(root, "switch", "-qc", "feature");
    renameSync(join(root, "src/a.ts"), join(root, "src/b.ts"));
    write(root, "src/b.ts", `${source("a")}export const more = 1;\n`);

    for (const committed of [false, true]) {
      if (committed) commit(root);
      const { limits, renames } = await readBaseline(file, root);
      expect(renames).toEqual(new Map([["src/a.ts", "src/b.ts"]]));
      expect(limits).toEqual(counts({ "src/b.ts": 2 }));
      const recorded = carry(counts({ "src/a.ts": 2 }), renames, () => false);
      expect(compare(recorded, counts({ "src/b.ts": 2 }), limits)).toEqual({
        exceeded: [],
        stale: [],
        raised: [],
      });
      expect(compare(recorded, counts({ "src/b.ts": 3 }), limits).exceeded).toHaveLength(1);
    }
  },
);

test(
  "a rename on the default branch since the merge base moves its limits back",
  gitTimeout,
  async () => {
    const root = makeRepo();
    record(root, { "src/a.ts": 2 });
    commit(root);
    git(root, "switch", "-qc", "feature");
    git(root, "switch", "-q", "main");
    git(root, "mv", "src/a.ts", "src/main-name.ts");
    record(root, { "src/main-name.ts": 2 });
    commit(root);
    push(root);
    git(root, "switch", "-q", "feature");
    const { limits, behind } = await readBaseline(file, root);
    expect(limits).toEqual(counts({ "src/a.ts": 2 }));
    expect(behind).toBe(true);
  },
);

test(
  "on the default branch, a raise pushed straight to it is found through its first parent",
  gitTimeout,
  async () => {
    const root = makeRepo();
    record(root, { "src/a.ts": 2 });
    commit(root);
    record(root, { "src/a.ts": 3 });
    commit(root);
    push(root);
    const { limits } = await readBaseline(file, root);
    expect(compare(counts({ "src/a.ts": 3 }), counts({ "src/a.ts": 3 }), limits).raised).toEqual([
      { file: "src/a.ts", rule, allowed: 2, actual: 3 },
    ]);
  },
);

test(
  "a missing default branch or a shallow clone fails with the command that fixes it",
  gitTimeout,
  async () => {
    const root = makeRepo();
    await expect(readBaseline(file, root)).rejects.toThrow("git fetch origin main");
    write(root, "src/d.ts", source("d"));
    commit(root);
    const clone = tempDirectory();
    git(clone, "clone", "-q", "--depth", "1", `file://${root.replaceAll("\\", "/")}`, ".");
    await expect(readBaseline(file, clone)).rejects.toThrow("git fetch --unshallow origin");
  },
);
