// @vitest-environment node
// The strict check's command, with each tool replaced by one that finds what the test gives it:
// one problem from any tool makes the command exit nonzero, which fails npm run strict and the check.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Problem, Tool } from "./tool.ts";

const names = ["eslint", "tsc", "knip", "dependency-cruiser", "deno"] as const;
type Name = (typeof names)[number];

const found = vi.hoisted(() => new Map<string, Problem[]>());
const fake = (name: Name): Tool => ({
  name,
  find: () => Promise.resolve(found.get(name) ?? []),
});

vi.mock("./eslint.ts", () => ({ eslintTool: fake("eslint") }));
vi.mock("./tsc.ts", () => ({ tscTool: fake("tsc") }));
vi.mock("./knip.ts", () => ({ knipTool: fake("knip") }));
vi.mock("./dependency-cruiser.ts", () => ({ cruiseTool: fake("dependency-cruiser") }));
vi.mock("./deno.ts", () => ({ denoTool: fake("deno") }));

const argv = process.argv;

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  found.clear();
  process.exitCode = undefined;
});

afterEach(() => {
  process.argv = argv;
  process.exitCode = undefined;
  vi.restoreAllMocks();
});

/** Runs `node strict/check.ts <names>` in this process, and returns the code it exits with. */
async function runCheck(chosen: readonly Name[]): Promise<number | string | null | undefined> {
  process.argv = [argv[0] ?? "node", "strict/check.ts", ...chosen];
  vi.resetModules();
  await import("./check.ts");
  return process.exitCode;
}

test("every tool clean exits 0", async () => {
  expect(await runCheck(names)).toBe(0);
});

test.each(names)("one problem from %s exits 1, run alone or with every tool", async (name) => {
  found.set(name, [{ file: "src/a.ts", rule: "rule", message: "one problem" }]);
  expect(await runCheck([name])).toBe(1);
  expect(await runCheck(names)).toBe(1);
});
