// @vitest-environment node
// How each tool's output is read. A tool that couldn't run must never read as clean.
import { describe, expect, test } from "vitest";
import { cruiseTool, parseCruise } from "./dependency-cruiser.ts";
import { parseDenoCheck, parseDenoLint } from "./deno.ts";
import { parseKnip } from "./knip.ts";
import type { Output } from "./process.ts";
import { outsideProjects, parseTsc } from "./tsc.ts";

const root = process.platform === "win32" ? "C:/repo" : "/repo";
const output = (status: number | null, stdout: string, stderr = ""): Output => ({
  status,
  stdout,
  stderr,
});

describe("tsc", () => {
  const errors = [
    "src/a.ts(3,5): error TS2322: Type 'string | undefined' is not assignable to type 'string'.",
    "  Type 'undefined' is not assignable to type 'string'.",
    "scripts/b.mjs(1,1): error TS7006: Parameter 'x' implicitly has an 'any' type.",
  ].join("\n");

  test("reads each error, with the lines of its message", () => {
    const { problems } = parseTsc("tsconfig.json", output(2, errors), root);
    expect(problems).toEqual([
      {
        file: "src/a.ts",
        line: 3,
        column: 5,
        rule: "TS2322",
        message:
          "Type 'string | undefined' is not assignable to type 'string'. Type 'undefined' is not assignable to type 'string'.",
      },
      {
        file: "scripts/b.mjs",
        line: 1,
        column: 1,
        rule: "TS7006",
        message: "Parameter 'x' implicitly has an 'any' type.",
      },
    ]);
  });

  test("reads a config error under the project", () => {
    const { problems } = parseTsc(
      "tsconfig.json",
      output(1, "error TS5023: Unknown option 'x'."),
      root,
    );
    expect(problems).toEqual([
      { file: "tsconfig.json", rule: "TS5023", message: "Unknown option 'x'." },
    ]);
  });

  test("reads the files it lists", () => {
    const { files } = parseTsc(
      "tsconfig.json",
      output(0, `${root}/src/a.ts\n${root}/e2e/b.ts\n`),
      root,
    );
    expect(files).toEqual(["src/a.ts", "e2e/b.ts"]);
  });

  test.each([
    ["errors but exit 0", output(0, errors)],
    ["no errors but exit 2", output(2, "")],
    ["a crash", output(1, "", "Error: Cannot find module 'typescript'")],
    ["a line it doesn't know", output(0, "Version 5.9.3")],
    ["no exit status", output(null, "")],
  ])("throws on %s", (_, broken) => {
    expect(() => parseTsc("tsconfig.json", broken, root)).toThrow();
  });

  test("a source file in no project can never be allowed; a generated one needs none", () => {
    const files = ["src/a.ts", "tools/b.mjs", "README.md", "src/routeTree.gen.ts"];
    const outside = outsideProjects(files, new Set(["src/a.ts"]));
    expect(outside.map(({ file, rule }) => [file, rule])).toEqual([["tools/b.mjs", "no-project"]]);
  });
});

describe("knip", () => {
  const report = {
    issues: [
      {
        file: "src/a.ts",
        files: [],
        exports: [{ name: "unused", line: 3, col: 14 }, { name: "other" }],
        types: [{ name: "Unused" }],
        enumMembers: { Color: [{ name: "Red" }] },
      },
      { file: "package.json", dependencies: [{ name: "vaul", line: 77 }], devDependencies: [] },
      { file: "src/b.ts", files: [{ name: "src/b.ts" }] },
    ],
  };

  test("counts each issue under its file and type", () => {
    const problems = parseKnip(output(1, JSON.stringify(report)));
    expect(problems.map(({ file, rule, message }) => [file, rule, message])).toEqual([
      ["src/a.ts", "exports", "unused"],
      ["src/a.ts", "exports", "other"],
      ["src/a.ts", "types", "Unused"],
      ["src/a.ts", "enumMembers", "Red"],
      ["package.json", "dependencies", "vaul"],
      ["src/b.ts", "files", "src/b.ts"],
    ]);
  });

  test("a clean report is clean", () => {
    expect(parseKnip(output(0, JSON.stringify({ issues: [] })))).toEqual([]);
  });

  test.each([
    ["a config error", output(2, "", "ERROR: Unable to find config")],
    ["issues but exit 0", output(0, JSON.stringify(report))],
    ["no issues but exit 1", output(1, JSON.stringify({ issues: [] }))],
    ["a report of another shape", output(0, JSON.stringify({ files: [] }))],
    [
      "an issue type it can't read",
      output(1, JSON.stringify({ issues: [{ file: "a", exports: 3 }] })),
    ],
  ])("throws on %s", (_, broken) => {
    expect(() => parseKnip(broken)).toThrow();
  });
});

describe("deno check", () => {
  const url = `file:///${root.replace(/^\//u, "")}/supabase/functions/a/index.ts`;
  const two = [
    "Check file:///repo/supabase/functions/a/index.ts",
    "error: TS2322 [ERROR]: Type 'number' is not assignable to type 'string'.",
    "const x: string = 1;",
    "      ^",
    `    at ${url}:2:7`,
    "",
    "TS2304 [ERROR]: Cannot find name 'Worker'.",
    "new Worker('x');",
    `    at ${url}:3:5`,
    "",
    "Found 2 errors.",
  ].join("\n");

  test("reads each type error", () => {
    const { problems, neverAllowed } = parseDenoCheck(output(1, "", two), root);
    expect(problems.map(({ file, rule, line }) => [file, rule, line])).toEqual([
      ["supabase/functions/a/index.ts", "TS2322", 2],
      ["supabase/functions/a/index.ts", "TS2304", 3],
    ]);
    expect(neverAllowed).toEqual([]);
  });

  test("an error that stops the check can never be allowed", () => {
    const parse = `error: The module's source code could not be parsed: Expected ';' at ${url}:1:9`;
    const { problems, neverAllowed } = parseDenoCheck(output(1, "", parse), root);
    expect(problems).toEqual([]);
    expect(neverAllowed).toHaveLength(1);
  });

  test.each([
    ["fewer errors read than it found", output(1, "", two.replace("Found 2", "Found 3"))],
    ["errors but exit 0", output(0, "", two)],
    ["no errors but exit 1", output(1, "", "")],
    ["bun unable to fetch Deno", output(1, "", "bun x: package not found")],
  ])("throws on %s", (_, broken) => {
    expect(() => parseDenoCheck(broken, root)).toThrow();
  });
});

describe("deno lint", () => {
  const url = `file:///${root.replace(/^\//u, "")}/supabase/functions/a/index.ts`;
  const diagnostic = {
    filename: url,
    range: { start: { line: 4, col: 2 } },
    message: "Async arrow function has no 'await' expression.",
    code: "require-await",
  };
  const report = (diagnostics: unknown[], errors: unknown[] = []) =>
    JSON.stringify({ version: 1, diagnostics, errors, checked_files: [] });

  test("reads each diagnostic, with a column from 1", () => {
    const { problems } = parseDenoLint(output(1, report([diagnostic])), root);
    expect(problems).toEqual([
      {
        file: "supabase/functions/a/index.ts",
        rule: "require-await",
        line: 4,
        column: 3,
        message: diagnostic.message,
      },
    ]);
  });

  test("a file it can't parse can never be allowed", () => {
    const errors = [
      { file_path: `${root}/supabase/functions/a/index.ts`, message: "Expected ';'" },
    ];
    const { neverAllowed } = parseDenoLint(output(1, report([], errors)), root);
    expect(neverAllowed.map(({ file }) => file)).toEqual(["supabase/functions/a/index.ts"]);
  });

  test.each([
    ["diagnostics but exit 0", output(0, report([diagnostic]))],
    ["none but exit 1", output(1, report([]))],
    ["output that isn't JSON", output(1, "error: unknown flag --json")],
  ])("throws on %s", (_, broken) => {
    expect(() => parseDenoLint(broken, root)).toThrow();
  });
});

describe("dependency-cruiser", () => {
  const cycle = {
    type: "cycle",
    from: "src/a.ts",
    to: "src/b.ts",
    rule: { severity: "error", name: "no-circular" },
    cycle: [
      { name: "src/b.ts", dependencyTypes: ["local"] },
      { name: "src/a.ts", dependencyTypes: ["local"] },
    ],
  };
  const orphan = {
    from: "src/c.ts",
    to: "src/c.ts",
    rule: { severity: "error", name: "no-orphans" },
  };
  const cruise = (violations: unknown[], extra: object = {}) =>
    JSON.stringify({ summary: { violations, totalCruised: 3, error: 0, ...extra } });

  test("every violation counts; only those not in the known file are unrecorded", () => {
    const known = { ...cycle, rule: { ...cycle.rule, severity: "ignore" } };
    const found = parseCruise(output(0, cruise([known, orphan], { error: 1 })));
    expect(found.problems.map(({ file, rule, message }) => [file, rule, message])).toEqual([
      ["src/a.ts", "no-circular", "src/a.ts -> src/b.ts -> src/a.ts"],
      ["src/c.ts", "no-orphans", "src/c.ts -> src/c.ts"],
    ]);
    expect(found.unrecorded?.map(({ file }) => file)).toEqual(["src/c.ts"]);
  });

  test.each([
    [
      "no files read",
      output(0, JSON.stringify({ summary: { violations: [], totalCruised: 0, error: 0 } })),
    ],
    ["errors it didn't list", output(0, cruise([], { error: 2 }))],
    ["a config error", output(1, "", "ERROR: Invalid regular expression")],
  ])("throws on %s", (_, broken) => {
    expect(() => parseCruise(broken)).toThrow();
  });

  test("a renamed file's violations move to its new path, in the cycle too", () => {
    const carried = cruiseTool.carry(JSON.stringify([cycle]), (file) =>
      file.replace("b.ts", "d.ts"),
    );
    expect(JSON.parse(carried)).toEqual([
      {
        ...cycle,
        to: "src/d.ts",
        cycle: [{ ...cycle.cycle[0], name: "src/d.ts" }, cycle.cycle[1]],
      },
    ]);
  });

  test("a prune keeps only the known violations still found", () => {
    const known = JSON.stringify([cycle, orphan]);
    const pruned = cruiseTool.prune(known, parseCruise(output(0, cruise([cycle], { error: 1 }))));
    expect(JSON.parse(pruned)).toEqual([cycle]);
  });

  test("counts the known file per file and rule", () => {
    const counts = cruiseTool.parse(JSON.stringify([cycle, orphan, orphan]), "known");
    expect(counts).toEqual(
      new Map([
        ["src/a.ts", new Map([["no-circular", 1]])],
        ["src/c.ts", new Map([["no-orphans", 2]])],
      ]),
    );
  });
});
