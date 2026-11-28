// Keys the browser specs in throwaway repos, and checks e2e/spec-map.ts names every spec.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { specScreens } from "../e2e/spec-map.ts";
import { specProjects } from "../e2e/spec-projects.ts";
import { repeats } from "../e2e/spec-runs.ts";
import { type SpecMap, specFiles, specRuns, specRunsFor } from "./browser-specs.ts";
import { parts } from "./parts.ts";
import type { Claim } from "./passes.ts";
import { repoRoot } from "./process.ts";

const created: string[] = [];

afterAll(() => {
  for (const directory of created) {
    rmSync(directory, { recursive: true, force: true, maxRetries: 5 });
  }
});

const browserTests = parts.find((part) => part.kind === "per spec");
if (browserTests?.kind !== "per spec") throw new Error("the check has no browser tests part");
const browserRun = browserTests.run;
const everyPart: Claim[] = [
  ...parts.flatMap((part) => (part.kind === "reused" ? [part] : [])),
  { reads: browserTests.claims },
];

/** Specs on disk with no entry in the map, and entries with no spec on disk. */
function mismatches(root: string, map: SpecMap) {
  const named = Object.keys(map.specScreens).map((name) => `e2e/${name}`);
  const onDisk = specFiles(root);
  return {
    unmapped: onDisk.filter((spec) => !named.includes(spec)),
    gone: named.filter((spec) => !onDisk.includes(spec)),
  };
}

/** Two screens, each with a spec, a layout both share and a component only one imports. */
class Repo {
  readonly root = mkdtempSync(join(tmpdir(), "check-specs-"));
  readonly specScreens: Record<string, string[]> = {
    "leads.spec.ts": ["src/routes/leads.tsx"],
    "staff.spec.ts": ["src/routes/staff.tsx"],
  };
  readonly map: SpecMap = {
    shared: ["src/routes/__root.tsx"],
    sharedAlone: [],
    specScreens: this.specScreens,
  };

  constructor() {
    created.push(this.root);
    this.git("init", "-q", "--template=");
    const files = {
      "package.json": '{ "name": "fixture", "type": "module" }\n',
      "src/routes/__root.tsx": 'import { session } from "@/lib/auth";\nexport { session };\n',
      "src/lib/auth.ts": "export const session = 1;\n",
      "src/routes/leads.tsx": 'import { Panel } from "../components/panel";\nexport { Panel };\n',
      "src/components/panel.tsx": "export const Panel = 1;\n",
      "src/routes/staff.tsx": "export const staff = 1;\n",
      "src/test/setup.ts": "export {};\n",
      "e2e/helpers.ts": "export const helper = 1;\n",
      "e2e/leads.spec.ts": "// leads\n",
      "e2e/staff.spec.ts": "// staff\n",
    };
    for (const [path, text] of Object.entries(files)) this.write(path, text);
    this.git("add", "--all");
    this.git("commit", "-q", "-m", "start");
    this.git("update-ref", "refs/remotes/origin/main", "HEAD");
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

  runs() {
    return specRuns(browserRun, everyPart, this.root, this.map);
  }

  async keys(): Promise<Map<string, string | undefined>> {
    return new Map((await this.runs()).map(({ spec, key }) => [spec, key]));
  }

  /** The specs whose keys differ from `before`. */
  async changed(before: Map<string, string | undefined>): Promise<string[]> {
    const after = await this.keys();
    return [...after.keys()].filter((spec) => after.get(spec) !== before.get(spec));
  }
}

test("e2e/spec-map.ts names every spec in e2e/, and only those", () => {
  const found = mismatches(repoRoot, { shared: [], sharedAlone: [], specScreens });
  expect(found, "Add each spec to e2e/spec-map.ts with the screens it opens").toEqual({
    unmapped: [],
    gone: [],
  });
});

test("each spec that expects the sign-in screen maps it", () => {
  const signIn = "src/routes/index.tsx";
  const expecting = specFiles(repoRoot).filter((spec) =>
    /getByRole\("heading", \{ name: "Sign in" \}\)/u.test(
      readFileSync(join(repoRoot, spec), "utf8"),
    ),
  );
  expect(expecting.length).toBeGreaterThan(0);
  const missing = expecting.filter(
    (spec) => specScreens[spec.slice("e2e/".length)]?.includes(signIn) !== true,
  );
  expect(missing, `Add ${signIn} to these specs' screens in e2e/spec-map.ts`).toEqual([]);
});

test("a spec added to e2e/ but not to the map is found, runs, and has no key", async () => {
  const repo = new Repo();
  repo.write("e2e/new.spec.ts", "// new\n");
  expect(mismatches(repo.root, repo.map)).toEqual({ unmapped: ["e2e/new.spec.ts"], gone: [] });
  const added = (await repo.runs()).find(({ spec }) => spec === "e2e/new.spec.ts");
  expect(added).toEqual({ spec: "e2e/new.spec.ts", key: undefined, repeated: true });
});

test.concurrent(
  "changing one screen's source changes only its specs' keys; a shared path changes every spec's",
  { timeout: 60_000 },
  async () => {
    const repo = new Repo();
    const before = await repo.keys();
    expect([...before.values()].every((key) => key !== undefined)).toBe(true);

    repo.write("src/components/panel.tsx", "export const Panel = 2;\n");
    expect(await repo.changed(before)).toEqual(["e2e/leads.spec.ts"]);
    const panelChanged = await repo.keys();

    repo.write("src/routes/staff.tsx", "export const staff = 2;\n");
    expect(await repo.changed(panelChanged)).toEqual(["e2e/staff.spec.ts"]);
    const staffChanged = await repo.keys();

    // A unit test's helper is no spec's.
    repo.write("src/test/setup.ts", "export const setup = 1;\n");
    expect(await repo.changed(staffChanged)).toEqual([]);

    // What the shared layout imports, e2e's helpers, and app code no screen imports are every spec's.
    const everySpec = ["e2e/leads.spec.ts", "e2e/staff.spec.ts"];
    for (const [path, text] of [
      ["src/lib/auth.ts", "export const session = 2;\n"],
      ["e2e/helpers.ts", "export const helper = 2;\n"],
      ["src/lib/unused.ts", "export const unused = 1;\n"],
    ] as const) {
      const keys = await repo.keys();
      repo.write(path, text);
      expect(await repo.changed(keys), path).toEqual(everySpec);
    }
  },
);

test.concurrent(
  "a spec the branch adds or edits runs 3 times; one it leaves alone runs once",
  { timeout: 60_000 },
  async () => {
    const repo = new Repo();
    const repeated = async () =>
      (await repo.runs()).filter((run) => run.repeated).map(({ spec }) => spec);
    expect(await repeated()).toEqual([]);

    repo.specScreens["added.spec.ts"] = ["src/routes/staff.tsx"];
    repo.write("e2e/added.spec.ts", "// added\n");
    repo.git("add", "--all");
    repo.git("commit", "-q", "-m", "add a spec");
    repo.write("e2e/staff.spec.ts", "// staff, edited\n");
    expect(await repeated()).toEqual(["e2e/added.spec.ts", "e2e/staff.spec.ts"]);

    const runs = specRunsFor(await repo.runs());
    expect(runs).toEqual({
      once: ["e2e/leads.spec.ts"],
      repeated: ["e2e/added.spec.ts", "e2e/staff.spec.ts"],
    });
    expect(specProjects(JSON.stringify(runs))).toEqual([
      { name: "once", testMatch: [/[\\/]leads\.spec\.ts$/u] },
      {
        name: `${String(repeats)} times`,
        testMatch: [/[\\/]added\.spec\.ts$/u, /[\\/]staff\.spec\.ts$/u],
        repeatEach: 3,
      },
    ]);
  },
);

test("without the default branch to compare with, every spec runs 3 times", async () => {
  const repo = new Repo();
  repo.git("update-ref", "-d", "refs/remotes/origin/main");
  expect((await repo.runs()).every(({ repeated }) => repeated)).toBe(true);
});

test("Playwright runs every spec once when the check names none", () => {
  expect(specProjects(undefined)).toBeUndefined();
  expect(() => specProjects('{"once": "e2e/a.spec.ts"}')).toThrow(/must be/u);
});
