// @vitest-environment node
import { describe, expect, test } from "vitest";
import { type Found, type Prepared, type Problem, check, countedTool, judge } from "./counted.ts";
import { formatCounts } from "./counts.ts";

const problem = (file: string, rule = "TS2322"): Problem => ({ file, rule, message: "m" });
const found = (problems: Problem[], neverAllowed: Problem[] = []): Found => ({
  problems,
  neverAllowed,
});
const tool = countedTool("tsc", "strict/tsc-counts.json", () => Promise.resolve(found([])));
const counts = (files: Record<string, Record<string, number>>) =>
  formatCounts(
    new Map(Object.entries(files).map(([file, rules]) => [file, new Map(Object.entries(rules))])),
  );
const prepared = (carried: string, limits?: string): Prepared => ({
  carried,
  unread: "",
  baseline: {
    limits: limits === undefined ? undefined : tool.parse(limits, "main"),
    renames: new Map(),
    behind: false,
  },
});

describe("a counted check", () => {
  const recorded = counts({ "src/a.ts": { TS2322: 2 } });

  test("passes when it finds what the file allows", () => {
    const verdict = judge(
      tool,
      prepared(recorded, recorded),
      found([problem("src/a.ts"), problem("src/a.ts")]),
    );
    expect(verdict.passed).toBe(true);
  });

  test("fails on a problem the file doesn't allow, and lists it", () => {
    const problems = [problem("src/a.ts"), problem("src/a.ts"), problem("src/b.ts")];
    const { passed, lines } = judge(tool, prepared(recorded, recorded), found(problems));
    expect(passed).toBe(false);
    expect(lines[0]).toBe("src/b.ts  TS2322  m");
    expect(lines.at(-1)).toMatch(/^tsc failed/u);
  });

  test("fails when a problem is fixed but its count is not lowered", () => {
    const verdict = judge(tool, prepared(recorded, recorded), found([problem("src/a.ts")]));
    expect(verdict.passed).toBe(false);
    expect(verdict.lines.join("\n")).toContain("npm run strict:prune");
  });

  test("fails when the file allows more than the default branch", () => {
    const main = counts({ "src/a.ts": { TS2322: 1 } });
    const verdict = judge(
      tool,
      prepared(recorded, main),
      found([problem("src/a.ts"), problem("src/a.ts")]),
    );
    expect(verdict.passed).toBe(false);
    expect(verdict.lines.join("\n")).toContain("allows more than origin/main");
  });

  test("fails on what can never be allowed, though every count is", () => {
    const syntax = problem("src/a.ts", "TS1109");
    const verdict = judge(
      tool,
      prepared(counts({ "src/a.ts": { TS1109: 1 } })),
      found([syntax], [syntax]),
    );
    expect(verdict.passed).toBe(false);
  });

  test("fails on what the tool says is unrecorded, though the counts match", () => {
    const swapped = problem("src/a.ts");
    const verdict = judge(tool, prepared(recorded), {
      ...found([problem("src/a.ts"), swapped]),
      unrecorded: [{ ...swapped, message: "another" }],
    });
    expect(verdict.passed).toBe(false);
  });

  test("fails when the default branch can't be read", () => {
    const verdict = judge(
      tool,
      { ...prepared(recorded), unread: "shallow" },
      found([problem("src/a.ts"), problem("src/a.ts")]),
    );
    expect(verdict.passed).toBe(false);
  });

  // check() reads the default branch with git, which is slow on a busy machine.
  test(
    "a tool that couldn't run fails, and never counts as clean",
    { timeout: 15_000 },
    async () => {
      const broken = countedTool("tsc", "strict/none.json", () =>
        Promise.reject(new Error("tsc is missing")),
      );
      const verdict = await check(broken);
      expect(verdict).toEqual({
        passed: false,
        lines: ["tsc could not run, so it can't pass:", "tsc is missing"],
      });
    },
  );
});

describe("a counts file", () => {
  test("moves a renamed file's counts to its new path", () => {
    const carried = tool.carry(counts({ "src/old.ts": { TS2322: 1 } }), (file) =>
      file === "src/old.ts" ? "src/new.ts" : file,
    );
    expect(carried).toBe(counts({ "src/new.ts": { TS2322: 1 } }));
  });

  test("prunes to what is found, and never raises a count", () => {
    const pruned = tool.prune(
      counts({ "src/a.ts": { TS2322: 2, TS7006: 1 } }),
      found([problem("src/a.ts"), problem("src/b.ts")]),
    );
    expect(pruned).toBe(counts({ "src/a.ts": { TS2322: 1 } }));
  });
});
