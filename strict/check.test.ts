// @vitest-environment node
// The check's strict part, run as the check runs it (npm run strict, which runs strict/check.ts
// once per tool), with each tool replaced by one that finds a problem when the test names it: one
// problem from any tool makes the part exit nonzero, which fails npm run check.
import { spawn } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { parts } from "./parts.ts";
import { repoRoot } from "./process.ts";

const names = ["eslint", "tsc", "knip", "dependency-cruiser", "deno"] as const;
type Name = (typeof names)[number];
const tools: Record<Name, { file: string; exported: string }> = {
  eslint: { file: "eslint.ts", exported: "eslintTool" },
  tsc: { file: "tsc.ts", exported: "tscTool" },
  knip: { file: "knip.ts", exported: "knipTool" },
  "dependency-cruiser": { file: "dependency-cruiser.ts", exported: "cruiseTool" },
  deno: { file: "deno.ts", exported: "denoTool" },
};

const problemVariable = "STRICT_TEST_PROBLEM_FROM";

/**
 * Loaded into every Node process the part starts, through NODE_OPTIONS: each tool's module becomes
 * one that finds one problem when the variable names it, and none otherwise.
 */
const fakeTools = `
import { registerHooks } from "node:module";
const fakes = new Map(${JSON.stringify(
  names.map((name) => [pathToFileURL(join(repoRoot, "strict", tools[name].file)).href, name]),
)}.map(([url, name]) => [url.toLowerCase(), name]));
const exported = ${JSON.stringify(Object.fromEntries(names.map((name) => [name, tools[name].exported])))};
registerHooks({
  load(url, context, next) {
    const name = fakes.get(url.toLowerCase());
    if (name === undefined) return next(url, context);
    const source = "export const " + exported[name] + " = { name: " + JSON.stringify(name) +
      ", find: async () => process.env.${problemVariable} === " + JSON.stringify(name) +
      " ? [{ file: 'src/a.ts', rule: 'rule', message: 'one problem' }] : [] };";
    return { format: "module", source, shortCircuit: true };
  },
});
`;

const strictPart = parts.find(({ name }) => name === "strict");

function runStrictPart(problemFrom?: Name): Promise<{ status: number | null; output: string }> {
  if (strictPart === undefined) throw new Error("The check has no strict part.");
  const { command, args, env } = strictPart.run;
  const imported = `data:text/javascript,${encodeURIComponent(fakeTools)}`;
  return new Promise((done, fail) => {
    // npm is found through PATH and .cmd files on Windows, which only a shell does.
    const child = spawn(command, args, {
      cwd: repoRoot,
      env: {
        ...process.env,
        ...env,
        NODE_OPTIONS: `--import=${imported}`,
        [problemVariable]: problemFrom ?? "",
      },
      shell: process.platform === "win32" && !command.endsWith(".exe"),
    });
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => (output += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => (output += chunk));
    child.on("error", fail);
    child.on("close", (status) => {
      done({ status, output });
    });
  });
}

test("the strict part passes when no tool finds a problem", async () => {
  const { status, output } = await runStrictPart();
  expect(output).toContain("Strict passed.");
  for (const name of names) expect(output).toContain(`${name} passed: no problems.`);
  expect(status).toBe(0);
});

test.each(names)("one problem from %s fails the strict part", async (name) => {
  const { status, output } = await runStrictPart(name);
  expect(output).toContain(`src/a.ts  rule  one problem`);
  expect(output).toContain(`Strict failed: ${name}.`);
  expect(status).not.toBe(0);
});
