// Every strict check, each in its own process at once: ESLint, tsc, knip, dependency-cruiser, and
// deno check and lint on the edge functions. Fails if any fails. A failed check's output is printed
// last, and ends with what failed.
// Usage: npm run strict
import { join } from "node:path";
import { diskTree, diskTreeVariable } from "./default-branch.ts";
import { repoRoot, run } from "./process.ts";

if (process.argv.length > 2) {
  console.error("npm run strict takes no arguments: it always checks the whole repo.");
  process.exit(2);
}

const checks: [string, string[]][] = [
  ["eslint", ["strict/lint.ts"]],
  ...["tsc", "knip", "dependency-cruiser", "deno"].map((name): [string, string[]] => [
    name,
    ["strict/check.ts", name],
  ]),
];

// Read once here: checks writing the same new git objects at once fail on Windows. If it can't be
// read, each check reports why.
const tree = await diskTree(repoRoot).catch(() => "");
const env = { ...process.env, [diskTreeVariable]: tree };

const results = await Promise.all(
  checks.map(async ([name, args]) => {
    const [script = "", ...rest] = args;
    const output = await run(process.execPath, [join(repoRoot, script), ...rest], { env });
    return { name, passed: output.status === 0, text: `${output.stdout}\n${output.stderr}`.trim() };
  }),
);

// Failures last, so that the end of the output has them.
const ordered = [
  ...results.filter(({ passed }) => passed),
  ...results.filter(({ passed }) => !passed),
];
for (const { name, text } of ordered) console.log(`\n===== ${name} =====\n${text}`);
console.log("");
for (const { name, passed } of ordered) console.log(`${passed ? "passed" : "FAILED"}  ${name}`);
const failed = results.filter(({ passed }) => !passed).map(({ name }) => name);
console.log(failed.length === 0 ? "\nStrict passed." : `\nStrict failed: ${failed.join(", ")}.`);
process.exitCode = failed.length === 0 ? 0 : 1;
