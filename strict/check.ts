// The named strict checks, one after another. Each fails on any problem it finds.
// Usage: node strict/check.ts <eslint|tsc|knip|dependency-cruiser|deno>...
import { cruiseTool } from "./dependency-cruiser.ts";
import { denoTool } from "./deno.ts";
import { eslintTool } from "./eslint.ts";
import { knipTool } from "./knip.ts";
import { type Tool, check } from "./tool.ts";
import { tscTool } from "./tsc.ts";

const tools = new Map<string, Tool>(
  [eslintTool, tscTool, knipTool, cruiseTool, denoTool].map((tool) => [tool.name, tool]),
);

const names = process.argv.slice(2);
const chosen = names.map((name) => tools.get(name));
if (names.length === 0 || chosen.includes(undefined)) {
  console.error(`Name the checks to run: ${[...tools.keys()].join(", ")}.`);
  process.exit(2);
}

let failed = false;
for (const tool of chosen) {
  if (tool === undefined) continue;
  const { passed, lines } = await check(tool);
  console.log(lines.join("\n"));
  failed ||= !passed;
}
process.exitCode = failed ? 1 : 0;
