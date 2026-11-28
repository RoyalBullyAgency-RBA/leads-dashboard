// One counted check, or with --prune the update of its file: renamed files' entries move to their
// new paths and each count falls to what the tool finds. A prune never raises a count.
// Usage: node strict/check.ts [--prune] <tsc|knip|dependency-cruiser|deno>...
import { type Tool, check, prune } from "./counted.ts";
import { cruiseTool } from "./dependency-cruiser.ts";
import { denoTool } from "./deno.ts";
import { knipTool } from "./knip.ts";
import { tscTool } from "./tsc.ts";

const tools = new Map<string, Tool>(
  [tscTool, knipTool, cruiseTool, denoTool].map((tool) => [tool.name, tool]),
);

const args = process.argv.slice(2);
const pruning = args[0] === "--prune";
const names = pruning ? args.slice(1) : args;
const chosen = names.map((name) => tools.get(name));
if (names.length === 0 || chosen.includes(undefined)) {
  console.error(`Name the checks to run: ${[...tools.keys()].join(", ")}.`);
  process.exit(2);
}

let failed = false;
for (const tool of chosen) {
  if (tool === undefined) continue;
  if (pruning) {
    console.log(await prune(tool));
    continue;
  }
  const { passed, lines } = await check(tool);
  console.log(lines.join("\n"));
  failed ||= !passed;
}
process.exitCode = failed ? 1 : 0;
