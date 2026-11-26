// knip: unused files, exports, types and dependencies, and imports of packages not listed.
import { z } from "zod";
import { type Found, type Problem, countedTool } from "./counted.ts";
import { type Output, failure, repoRoot, runPackage } from "./process.ts";

const item = z.object({
  name: z.string(),
  line: z.number().optional(),
  col: z.number().optional(),
});
/** Each issue type is a list, or in older reports a map of lists, of what it found. */
const items = z.union([z.array(item), z.record(z.string(), z.unknown())]);
const report = z.object({
  issues: z.array(z.object({ file: z.string() }).catchall(z.unknown())),
});

/** Every issue type knip reports, so one added in a later version is counted, not dropped. */
function itemsOf(value: unknown, type: string, output: Output): z.infer<typeof item>[] {
  const parsed = items.safeParse(value);
  if (!parsed.success) throw failure(`knip's ${type} could not be read`, output);
  if (Array.isArray(parsed.data)) return parsed.data;
  return Object.values(parsed.data).flatMap((nested) => itemsOf(nested, type, output));
}

/** knip's JSON report. Throws unless it ran to the end: 0 is clean, 1 found issues. */
export function parseKnip(output: Output): Problem[] {
  let json: unknown;
  try {
    json = JSON.parse(output.stdout);
  } catch {
    throw failure("knip", output);
  }
  const parsed = report.safeParse(json);
  if (!parsed.success) throw failure("knip's report could not be read", output);
  const problems: Problem[] = [];
  for (const { file, ...types } of parsed.data.issues) {
    for (const [type, value] of Object.entries(types)) {
      if (type === "owners") continue;
      for (const { name, line, col } of itemsOf(value, type, output)) {
        problems.push({ file, rule: type, line, column: col, message: name });
      }
    }
  }
  const clean = output.status === 0 && problems.length === 0;
  if (!clean && !(output.status === 1 && problems.length > 0)) throw failure("knip", output);
  return problems;
}

async function findKnip(root = repoRoot): Promise<Found> {
  const args = ["--config", "strict/knip.config.ts", "--reporter", "json", "--no-progress"];
  const output = await runPackage("knip/bin/knip.js", args, root);
  return { problems: parseKnip(output), neverAllowed: [] };
}

export const knipTool = countedTool("knip", "strict/knip-counts.json", () => findKnip());
