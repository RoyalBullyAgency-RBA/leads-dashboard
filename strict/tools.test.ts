// @vitest-environment node
// How each tool's output is read. A tool that couldn't run must never read as clean, and one
// problem from any tool fails its check.
import { describe, expect, test } from "vitest";
import { parseCruise } from "./dependency-cruiser.ts";
import { parseDenoCheck, parseDenoLint } from "./deno.ts";
import { parseEslint } from "./eslint.ts";
import { parseKnip } from "./knip.ts";
import type { Output } from "./process.ts";
import { type Problem, check, judge } from "./tool.ts";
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

  test("a source file in no project is a problem; a generated one needs none", () => {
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

  test("lists each issue under its file and type", () => {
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
    const problems = parseDenoCheck(output(1, "", two), root);
    expect(problems.map(({ file, rule, line }) => [file, rule, line])).toEqual([
      ["supabase/functions/a/index.ts", "TS2322", 2],
      ["supabase/functions/a/index.ts", "TS2304", 3],
    ]);
  });

  test("an error that stops the check is a problem", () => {
    const parse = `error: The module's source code could not be parsed: Expected ';' at ${url}:1:9`;
    const problems = parseDenoCheck(output(1, "", parse), root);
    expect(problems.map(({ file, rule }) => [file, rule])).toEqual([
      ["supabase/functions", "deno-check"],
    ]);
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
    const problems = parseDenoLint(output(1, report([diagnostic])), root);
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

  test("a file it can't parse is a problem", () => {
    const errors = [
      { file_path: `${root}/supabase/functions/a/index.ts`, message: "Expected ';'" },
    ];
    const problems = parseDenoLint(output(1, report([], errors)), root);
    expect(problems.map(({ file }) => file)).toEqual(["supabase/functions/a/index.ts"]);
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

  test("reads each violation under the file it starts from, with its path", () => {
    const problems = parseCruise(output(0, cruise([cycle, orphan], { error: 2 })));
    expect(problems.map(({ file, rule, message }) => [file, rule, message])).toEqual([
      ["src/a.ts", "no-circular", "src/a.ts -> src/b.ts -> src/a.ts"],
      ["src/c.ts", "no-orphans", "src/c.ts -> src/c.ts"],
    ]);
  });

  test.each([
    [
      "no files read",
      output(0, JSON.stringify({ summary: { violations: [], totalCruised: 0, error: 0 } })),
    ],
    ["errors it didn't list", output(0, cruise([], { error: 2 }))],
    ["errors it listed but didn't count", output(0, cruise([orphan]))],
    ["a config error", output(1, "", "ERROR: Invalid regular expression")],
  ])("throws on %s", (_, broken) => {
    expect(() => parseCruise(broken)).toThrow();
  });
});

describe("eslint", () => {
  const linted = `${root}/src/a.ts`;
  const message = { ruleId: "no-console", message: "Unexpected console statement.", line: 2 };
  const lint = (messages: unknown[], suppressedMessages: unknown[] = []) =>
    JSON.stringify([{ filePath: linted, messages, suppressedMessages }]);

  test("reads each message, and one without a rule as a problem too", () => {
    const parsing = { ruleId: null, message: "Parsing error: ';' expected." };
    const problems = parseEslint(output(1, lint([message, parsing])), root);
    expect(problems.map(({ file, rule, line }) => [file, rule, line])).toEqual([
      ["src/a.ts", "no-console", 2],
      ["src/a.ts", "eslint", undefined],
    ]);
  });

  test("a problem a suppressions file hides is still a problem", () => {
    const problems = parseEslint(output(0, lint([], [message])), root);
    expect(problems.map(({ rule }) => rule)).toEqual(["no-console"]);
  });

  test.each([
    ["a crash", output(2, "", "Oops! Something went wrong!")],
    ["problems but no report", output(1, lint([]))],
    ["output that isn't JSON", output(1, "Error")],
  ])("throws on %s", (_, broken) => {
    expect(() => parseEslint(broken, root)).toThrow();
  });
});

describe("each tool fails its check on one problem, and passes on none", () => {
  const url = `file:///${root.replace(/^\//u, "")}/supabase/functions/a/index.ts`;
  const deno = (diagnostics: unknown[]) =>
    JSON.stringify({ diagnostics, errors: [], checked_files: [] });
  const cruise = (violations: unknown[]) =>
    JSON.stringify({ summary: { violations, totalCruised: 3, error: violations.length } });
  const orphan = {
    from: "src/c.ts",
    to: "src/c.ts",
    rule: { severity: "error", name: "no-orphans" },
  };
  const tools: [string, () => Problem[], () => Problem[]][] = [
    [
      "eslint",
      () =>
        parseEslint(
          output(
            1,
            JSON.stringify([
              { filePath: `${root}/src/a.ts`, messages: [{ ruleId: "no-console", message: "x" }] },
            ]),
          ),
          root,
        ),
      () =>
        parseEslint(
          output(0, JSON.stringify([{ filePath: `${root}/src/a.ts`, messages: [] }])),
          root,
        ),
    ],
    [
      "tsc",
      () =>
        parseTsc("tsconfig.json", output(2, "src/a.ts(1,1): error TS2322: Wrong type."), root)
          .problems,
      () => parseTsc("tsconfig.json", output(0, ""), root).problems,
    ],
    [
      "knip",
      () =>
        parseKnip(
          output(1, JSON.stringify({ issues: [{ file: "src/a.ts", exports: [{ name: "a" }] }] })),
        ),
      () => parseKnip(output(0, JSON.stringify({ issues: [] }))),
    ],
    [
      "dependency-cruiser",
      () => parseCruise(output(0, cruise([orphan]))),
      () => parseCruise(output(0, cruise([]))),
    ],
    [
      "deno",
      () =>
        parseDenoLint(
          output(
            1,
            deno([
              {
                filename: url,
                range: { start: { line: 1, col: 0 } },
                message: "x",
                code: "no-var",
              },
            ]),
          ),
          root,
        ),
      () => [...parseDenoCheck(output(0, ""), root), ...parseDenoLint(output(0, deno([])), root)],
    ],
  ];

  test.each(tools)("%s", async (name, one, none) => {
    const failed = await check({ name, find: () => Promise.resolve(one()) });
    expect(failed.passed).toBe(false);
    expect(failed.lines.at(-1)).toBe(`${name} failed: 1 problem, listed above. Fix them.`);
    expect((await check({ name, find: () => Promise.resolve(none()) })).passed).toBe(true);
  });

  test("a tool that couldn't run fails", async () => {
    const broken = await check({
      name: "knip",
      find: () => Promise.resolve(parseKnip(output(2, ""))),
    });
    expect(broken.passed).toBe(false);
    expect(broken.lines[0]).toBe("knip could not run, so it can't pass:");
  });

  test("lists each problem with its place", () => {
    const problem = {
      file: "src/a.ts",
      rule: "TS2322",
      line: 3,
      column: 5,
      message: "Wrong\n type.",
    };
    expect(judge("tsc", [problem]).lines[0]).toBe("src/a.ts:3:5  TS2322  Wrong type.");
  });
});
