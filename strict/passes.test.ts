// Keys the check's parts in throwaway repos, and runs the strict-tooling tests part there through
// the check's runner, with a fake suite and its own home folder.
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { type SpecMap, specRuns } from "./browser-specs.ts";
import { parts, strictTestsNeverRead, strictToolingTests } from "./parts.ts";
import { type Claim, type ReusedPart, objectIds, partKey, unclaimedPaths } from "./passes.ts";
import { repoRoot } from "./process.ts";

const created: string[] = [];

afterAll(() => {
  for (const directory of created)
    rmSync(directory, { recursive: true, force: true, maxRetries: 5 });
});

function makeDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "check-passes-"));
  created.push(directory);
  return directory;
}

if (strictToolingTests.kind !== "reused")
  throw new Error("the strict-tooling tests part is unkeyed");
const part: ReusedPart = strictToolingTests;
const reusedParts = parts.flatMap((each) => (each.kind === "reused" ? [each] : []));
const browserTests = parts.find((each) => each.kind === "per spec");
if (browserTests?.kind !== "per spec") throw new Error("the check has no browser tests part");
const browserRun = browserTests.run;
const everyPart: Claim[] = [...reusedParts, { reads: browserTests.claims }];
/** The fixture's one spec, covering its one screen. */
const fixtureMap: SpecMap = {
  shared: ["public/"],
  sharedAlone: [],
  specScreens: { "app.spec.ts": ["src/app.ts"] },
};
const appSpec = "browser tests: e2e/app.spec.ts";
const everyName = [...reusedParts.map(({ name }) => name), appSpec];

class Repo {
  readonly root = makeDirectory();

  constructor() {
    this.git("init", "-q", "--template=");
    this.write("package.json", '{ "name": "fixture", "type": "module" }\n');
    this.write("bun.lock", "{ lockfileVersion: 1 }\n");
    this.write("strict/counts.ts", "export const counts = 1;\nexport const more = 2;\n");
    this.write("strict/tsc-counts.json", "{}\n");
    this.commit();
  }

  git(...args: string[]): string {
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([name]) => !/^git_/iu.test(name)),
    );
    const identity = ["-c", "user.name=test", "-c", "user.email=test@example.com"];
    const output = spawnSync("git", [...identity, ...args], {
      cwd: this.root,
      env,
      encoding: "utf8",
    });
    if (output.status !== 0) throw new Error(output.stderr);
    return output.stdout;
  }

  write(path: string, text: string): void {
    mkdirSync(dirname(join(this.root, path)), { recursive: true });
    writeFileSync(join(this.root, path), text);
  }

  read(path: string): string {
    return readFileSync(join(this.root, path), "utf8");
  }

  commit(): void {
    this.git("add", "--all");
    this.git("commit", "-q", "--allow-empty", "-m", "change");
  }

  key(): Promise<string> {
    return partKey(part, everyPart, this.root);
  }
}

test.concurrent("a file checked out with CRLF and written with LF give the same key", async () => {
  const repo = new Repo();
  repo.git("config", "core.autocrlf", "true");
  rmSync(join(repo.root, "strict/counts.ts"));
  repo.git("checkout", "--", "strict/counts.ts");
  expect(repo.read("strict/counts.ts")).toBe(
    "export const counts = 1;\r\nexport const more = 2;\r\n",
  );
  const checkedOut = await repo.key();

  repo.write("strict/counts.ts", "export const counts = 1;\nexport const more = 2;\n");
  expect(await repo.key()).toBe(checkedOut);
});

test.concurrent("a same-size edit in the second git wrote its index changes the key", async () => {
  const repo = new Repo();
  // Only the file's size and time then tell git it changed.
  repo.git("config", "core.trustctime", "false");
  const counts = join(repo.root, "strict/counts.ts");
  // The second's last moments, where a time rounded to the millisecond falls in the next second.
  const second = Date.parse("2026-01-01T00:00:00Z") / 1000;
  const edited = second + 0.9998;
  utimesSync(counts, edited, edited);
  repo.commit();
  // As if git wrote its index in that second, and the file changed again within it.
  utimesSync(join(repo.root, ".git/index"), second + 0.9996, second + 0.9996);
  const committed = await repo.key();
  repo.write("strict/counts.ts", "export const counts = 3;\nexport const more = 4;\n");
  utimesSync(counts, edited, edited);
  expect(await repo.key()).not.toBe(committed);
});

test.concurrent(
  "editing a file the strict-tooling tests never read keeps their key; editing what they read or the lockfile changes it",
  async () => {
    const repo = new Repo();
    const committed = await repo.key();
    repo.write("strict/tsc-counts.json", '{ "src/a.ts": { "TS2322": 1 } }\n');
    repo.write("src/app.ts", "export const app = 1;\n");
    expect(await repo.key()).toBe(committed);

    repo.write("strict/counts.ts", "export const counts = 2;\n");
    const countsEdited = await repo.key();
    expect(countsEdited).not.toBe(committed);

    repo.write("bun.lock", "{ lockfileVersion: 2 }\n");
    expect(await repo.key()).not.toBe(countsEdited);
  },
);

/** A repo with a file each part reads, and a way to tell which parts' keys changed. */
function makePartsRepo() {
  const repo = new Repo();
  for (const path of [
    "tsconfig.json",
    "strict/check-all.ts",
    "src/app.ts",
    "e2e/app.spec.ts",
    "supabase/functions/send/index.ts",
    "supabase/migrations/1_tables.sql",
    "docs/notes.md",
  ]) {
    repo.write(path, `// ${path}\n`);
  }
  repo.commit();
  const keys = async () => {
    const [spec] = await specRuns(browserRun, everyPart, repo.root, fixtureMap);
    return new Map([
      ...(await Promise.all(
        reusedParts.map(async (each): Promise<[string, string]> => [
          each.name,
          await partKey(each, everyPart, repo.root),
        ]),
      )),
      [appSpec, spec?.key ?? "no key"],
    ]);
  };
  /** The names of the parts whose keys differ from `before`. */
  const changed = async (before: Map<string, string>) => {
    const after = await keys();
    return everyName.filter((name) => after.get(name) !== before.get(name));
  };
  return { repo, keys, changed };
}

test.concurrent(
  "changing an edge function changes the keys of only the parts that read it",
  { timeout: 60_000 },
  async () => {
    const { repo, keys, changed } = makePartsRepo();
    const before = await keys();
    repo.write("supabase/functions/send/index.ts", "export const sent = true;\n");
    expect(await changed(before)).toEqual(["strict", "unit tests"]);
  },
);

test.concurrent.for([
  "bun.lock",
  "package.json",
  "tsconfig.json",
  "tsconfig.app.json",
  "strict/check-all.ts",
])("changing %s changes every part's key", { timeout: 60_000 }, async (path) => {
  const { repo, keys, changed } = makePartsRepo();
  const before = await keys();
  repo.write(path, "changed\n");
  expect(await changed(before)).toEqual(everyName);
});

test.concurrent(
  "a new file at the root that no part claims changes every part's key; one under docs/ changes none",
  { timeout: 60_000 },
  async () => {
    const { repo, keys, changed } = makePartsRepo();
    const before = await keys();
    repo.write("docs/more.md", "More notes.\n");
    repo.write("NOTES.md", "Notes.\n");
    expect(await changed(before)).toEqual([]);

    repo.write("deploy.toml", "region = 1\n");
    expect(await changed(before)).toEqual(everyName);

    // While it is there, a change to a file only one part claims changes every part's key.
    const unclaimedThere = await keys();
    repo.write("supabase/migrations/1_tables.sql", "create table leads ();\n");
    expect(await changed(unclaimedThere)).toEqual(everyName);
  },
);

test.concurrent(
  "a file no part claims is found, and the Dependabot automerge workflow is claimed",
  { timeout: 60_000 },
  async () => {
    const { repo } = makePartsRepo();
    repo.write(".github/workflows/dependabot-automerge.yml", "on: pull_request\n");
    expect(unclaimedPaths(everyPart, await objectIds(repo.root))).toEqual([]);
    repo.write("deploy.toml", "region = 1\n");
    expect(unclaimedPaths(everyPart, await objectIds(repo.root))).toEqual(["deploy.toml"]);
  },
);

test.concurrent(
  "a source file in a directory another part claims changes the strict part's key",
  { timeout: 60_000 },
  async () => {
    const { repo, keys, changed } = makePartsRepo();
    const before = await keys();
    repo.write("public/runtime.js", "export const invalid = ;\n");
    expect(await changed(before)).toEqual(["strict", "build", appSpec]);
  },
);

test.concurrent(
  "a new commit that only edits docs/ keeps the strict part's key; moving the default branch changes it",
  { timeout: 60_000 },
  async () => {
    const { repo, keys, changed } = makePartsRepo();
    repo.git("update-ref", "refs/remotes/origin/main", "HEAD");
    repo.write("src/app.ts", "export const app = 2;\n");
    repo.commit();
    const before = await keys();

    repo.write("docs/notes.md", "Edited.\n");
    repo.commit();
    expect(await changed(before)).toEqual([]);

    repo.git("update-ref", "refs/remotes/origin/main", "HEAD");
    expect(await changed(before)).toEqual(["strict"]);
  },
);

/** A repo whose strict-tooling tests only count their runs, in a log outside the repo. */
function makeSuiteRepo() {
  const repo = new Repo();
  for (const file of ["spec-map", "spec-runs"]) {
    repo.write(`e2e/${file}.ts`, readFileSync(join(repoRoot, "e2e", `${file}.ts`), "utf8"));
  }
  for (const file of [
    "browser-specs",
    "counts",
    "default-branch",
    "deno-version",
    "parts",
    "passes",
    "process",
    "run-parts",
  ]) {
    copyFileSync(join(repoRoot, "strict", `${file}.ts`), join(repo.root, "strict", `${file}.ts`));
  }
  repo.write(
    "package.json",
    '{ "name": "fixture", "type": "module", "scripts": { "test:strict": "node suite.js" } }\n',
  );
  repo.write(
    "suite.js",
    'import { appendFileSync } from "node:fs";\nappendFileSync(process.env.SUITE_LOG, "ran\\n");\n',
  );
  repo.write(
    "check.ts",
    [
      'import { strictToolingTests } from "./strict/parts.ts";',
      'import { runParts } from "./strict/run-parts.ts";',
      "if (!(await runParts([strictToolingTests]))) process.exit(1);",
      "",
    ].join("\n"),
  );
  repo.commit();
  const home = makeDirectory();
  const log = join(makeDirectory(), "runs.log");
  const check = (env: Record<string, string> = {}, status = 0) => {
    const output = spawnSync(process.execPath, ["check.ts"], {
      cwd: repo.root,
      encoding: "utf8",
      // The orchestrator may be running these tests trusted; each run here is trusted only if it says so.
      env: {
        ...Object.fromEntries(
          Object.entries(process.env).filter(
            ([name]) => !/^(git_|ORCHESTRATOR_TRUSTED$|CHECK_FULL$)/iu.test(name),
          ),
        ),
        HOME: home,
        USERPROFILE: home,
        SUITE_LOG: log,
        ...env,
      },
    });
    expect(output.status, `${output.stdout}\n${output.stderr}`).toBe(status);
    return output.stdout;
  };
  /** Each line the suites wrote to the log. */
  const logged = () =>
    existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : [];
  const runs = () => logged().length;
  const passes = () => {
    const directory = join(home, ".cache", "leads-dashboard", "passes");
    return existsSync(directory) ? readdirSync(directory) : [];
  };
  return { repo, check, runs, logged, passes };
}

test.concurrent(
  "only a trusted run records a pass, the next run skips the part, and CHECK_FULL=1 runs it again",
  { timeout: 60_000 },
  () => {
    const { check, runs, passes } = makeSuiteRepo();
    check();
    expect(passes()).toEqual([]);
    expect(runs()).toBe(1);

    check({ ORCHESTRATOR_TRUSTED: "1" });
    expect(passes()).toHaveLength(1);
    expect(runs()).toBe(2);

    const skipped = check();
    expect(skipped).toMatch(
      /check 1\/1 strict-tooling tests: skipped, it has a pass for key [0-9a-f]{64}/u,
    );
    expect(runs()).toBe(2);

    expect(check({ CHECK_FULL: "1" })).not.toContain("skipped");
    expect(runs()).toBe(3);
  },
);

test.concurrent(
  "a spec missing from the map still runs when an earlier part fails, and records no pass",
  { timeout: 60_000 },
  () => {
    const { repo, check, logged, passes } = makeSuiteRepo();
    // The map test fails, as it does while a spec is missing from the map.
    repo.write("suite.js", "process.exit(1);\n");
    repo.write("e2e/staff.spec.ts", "// In the map.\n");
    repo.write("e2e/unmapped-demo.spec.ts", "// Not in the map.\n");
    repo.write(
      "browser.js",
      'import { appendFileSync } from "node:fs";\nappendFileSync(process.env.SUITE_LOG, process.env.E2E_SPEC_RUNS + "\\n");\n',
    );
    repo.write(
      "check.ts",
      [
        'import { browserTestsClaim } from "./strict/browser-specs.ts";',
        'import { strictToolingTests } from "./strict/parts.ts";',
        'import { runParts } from "./strict/run-parts.ts";',
        "const browserTests = {",
        '  kind: "per spec" as const,',
        '  name: "browser tests",',
        "  claims: browserTestsClaim,",
        '  run: { shown: "browser tests", command: process.execPath, args: ["browser.js"] },',
        "};",
        "if (!(await runParts([strictToolingTests, browserTests]))) process.exit(1);",
        "",
      ].join("\n"),
    );
    repo.commit();

    const output = check({ ORCHESTRATOR_TRUSTED: "1" }, 1);
    expect(logged()).toEqual([
      JSON.stringify({ once: [], repeated: ["e2e/unmapped-demo.spec.ts"] }),
    ]);
    expect(output).toMatch(/Check failed at part 1\/2 strict-tooling tests[^\n]*\s*$/u);
    expect(passes()).toEqual([]);
  },
);

test.concurrent(
  "the strict part is keyed without a standalone deno, as it runs the pinned one through Bun",
  { timeout: 60_000 },
  () => {
    const { repo } = makeSuiteRepo();
    repo.write(
      "key.ts",
      [
        'import { parts } from "./strict/parts.ts";',
        'import { partKey } from "./strict/passes.ts";',
        'const strict = parts.find((part) => part.name === "strict");',
        'if (strict?.kind !== "reused") throw new Error("no reused strict part");',
        "console.log(await partKey(strict, [strict]));",
        "",
      ].join("\n"),
    );
    // A deno first on PATH that always fails, as if none were installed.
    const broken = makeDirectory();
    writeFileSync(join(broken, "deno"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    writeFileSync(join(broken, "deno.cmd"), "@exit /b 1\r\n");
    const path = Object.keys(process.env).find((name) => name.toUpperCase() === "PATH") ?? "PATH";
    const output = spawnSync(process.execPath, ["key.ts"], {
      cwd: repo.root,
      encoding: "utf8",
      env: { ...process.env, [path]: `${broken}${delimiter}${process.env[path] ?? ""}` },
    });
    expect(output.status, output.stderr).toBe(0);
    expect(output.stdout).toMatch(/^[0-9a-f]{64}\s*$/u);
  },
);

test("no strict-tooling test imports a file their key leaves out", () => {
  const strict = join(repoRoot, "strict");
  const reached = new Set<string>();
  const visit = (file: string) => {
    if (reached.has(file)) return;
    reached.add(file);
    const text = readFileSync(join(strict, file), "utf8");
    for (const [, imported] of text.matchAll(/from "\.\/([^"]+)"/gu)) {
      if (imported !== undefined && existsSync(join(strict, imported))) visit(imported);
    }
  };
  for (const file of readdirSync(strict).filter((name) => name.endsWith(".test.ts"))) visit(file);

  const neverRead = [...strictTestsNeverRead].map((path) => path.replace(/^strict\//u, ""));
  for (const file of neverRead) expect(existsSync(join(strict, file)), file).toBe(true);
  expect(neverRead.filter((file) => reached.has(file))).toEqual([]);
});
