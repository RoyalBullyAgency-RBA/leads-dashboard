// @vitest-environment node
import { describe, expect, test } from "vitest";
import { type Counts, carry, compare, formatCounts, moveAll, parseCounts } from "./counts.ts";

const any = "@typescript-eslint/no-explicit-any";
const cast = "@typescript-eslint/consistent-type-assertions";

function counts(files: Record<string, Record<string, number>>): Counts {
  return new Map(
    Object.entries(files).map(([file, rules]) => [file, new Map(Object.entries(rules))]),
  );
}

const none = () => false;

describe("the comparison", () => {
  const main = counts({ "src/a.ts": { [any]: 2, [cast]: 1 } });

  test("a count raised above the default branch's fails", () => {
    const recorded = counts({ "src/a.ts": { [any]: 3, [cast]: 1 } });
    const { raised } = compare(recorded, recorded, main);
    expect(raised).toEqual([{ file: "src/a.ts", rule: any, allowed: 2, actual: 3 }]);
  });

  test("a new file or rule in the counts is a raise", () => {
    const recorded = counts({
      "src/a.ts": { [any]: 2, [cast]: 1, eqeqeq: 1 },
      "src/b.ts": { [any]: 1 },
    });
    const { raised } = compare(recorded, recorded, main);
    expect(raised).toEqual([
      { file: "src/a.ts", rule: "eqeqeq", allowed: 0, actual: 1 },
      { file: "src/b.ts", rule: any, allowed: 0, actual: 1 },
    ]);
  });

  test("the same counts pass", () => {
    expect(compare(main, main, main)).toEqual({ exceeded: [], stale: [], raised: [] });
  });

  test("fewer problems than recorded are stale", () => {
    const found = counts({ "src/a.ts": { [any]: 1 } });
    const { stale, exceeded, raised } = compare(main, found, main);
    expect(stale).toEqual([
      { file: "src/a.ts", rule: any, allowed: 1, actual: 2 },
      { file: "src/a.ts", rule: cast, allowed: 0, actual: 1 },
    ]);
    expect([exceeded, raised]).toEqual([[], []]);
  });

  test("more problems than recorded exceed", () => {
    const found = counts({ "src/a.ts": { [any]: 3, [cast]: 1 } });
    const { exceeded } = compare(main, found, main);
    expect(exceeded).toEqual([{ file: "src/a.ts", rule: any, allowed: 2, actual: 3 }]);
  });

  test("on the first landing nothing is raised", () => {
    const recorded = counts({ "src/a.ts": { [any]: 9 } });
    expect(compare(recorded, recorded, undefined)).toEqual({ exceeded: [], stale: [], raised: [] });
  });
});

describe("a rename", () => {
  const committed = counts({ "src/a.ts": { [any]: 2 }, "src/c.ts": { eqeqeq: 1 } });
  const renames = new Map([["src/a.ts", "src/b.ts"]]);
  // The default branch's counts, moved to today's paths as readBaseline does.
  const limits = moveAll(committed, renames);

  test("carries the entries to the new path and passes", () => {
    const recorded = carry(committed, renames, none);
    const found = counts({ "src/b.ts": { [any]: 2 }, "src/c.ts": { eqeqeq: 1 } });
    expect(recorded).toEqual(counts({ "src/b.ts": { [any]: 2 }, "src/c.ts": { eqeqeq: 1 } }));
    expect(compare(recorded, found, limits)).toEqual({ exceeded: [], stale: [], raised: [] });
  });

  test("with a new problem fails", () => {
    const recorded = carry(committed, renames, none);
    const found = counts({ "src/b.ts": { [any]: 3 }, "src/c.ts": { eqeqeq: 1 } });
    expect(compare(recorded, found, limits).exceeded).toEqual([
      { file: "src/b.ts", rule: any, allowed: 2, actual: 3 },
    ]);
  });

  test("with a raised count at the new path fails", () => {
    const pruned = counts({ "src/b.ts": { [any]: 3 }, "src/c.ts": { eqeqeq: 1 } });
    const recorded = carry(pruned, renames, none);
    expect(compare(recorded, recorded, limits).raised).toEqual([
      { file: "src/b.ts", rule: any, allowed: 2, actual: 3 },
    ]);
  });

  test("leaves entries alone once pruned to the new path", () => {
    const pruned = counts({ "src/b.ts": { [any]: 2 }, "src/c.ts": { eqeqeq: 1 } });
    expect(carry(pruned, renames, none)).toEqual(pruned);
  });

  test("leaves the entries of a file still at its old path", () => {
    expect(carry(committed, renames, () => true)).toEqual(committed);
  });
});

test("the counts read back as ESLint writes them", () => {
  const written = counts({ "src/a.ts": { [any]: 2 } });
  const json = formatCounts(written);
  expect(JSON.parse(json)).toEqual({ "src/a.ts": { [any]: { count: 2 } } });
  expect(parseCounts(json, "test")).toEqual(written);
  expect(() => parseCounts('{"src/a.ts":{"eqeqeq":{"count":0}}}', "test")).toThrow("above 0");
});
