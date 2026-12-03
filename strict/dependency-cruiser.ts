// dependency-cruiser with strict/dependency-cruiser.config.ts. Every violation fails it.
import { z } from "zod";
import { type Output, failure, repoFiles, repoRoot, runPackage } from "./process.ts";
import type { Problem, Tool } from "./tool.ts";
import { sourceFile } from "./tsc.ts";

const config = "strict/dependency-cruiser.config.ts";

const violation = z
  .object({
    from: z.string(),
    to: z.string(),
    rule: z.object({ name: z.string(), severity: z.string() }).passthrough(),
    cycle: z.array(z.object({ name: z.string() }).passthrough()).optional(),
  })
  .passthrough();
type Violation = z.infer<typeof violation>;

const report = z.object({
  summary: z.object({
    violations: z.array(violation),
    totalCruised: z.number(),
    error: z.number(),
  }),
});

/** One problem per violation, under the file it starts from, with its path as the message. */
function problemOf({ from, to, rule, cycle }: Violation): Problem {
  const path = cycle === undefined ? [from, to] : [from, ...cycle.map(({ name }) => name)];
  return { file: from, rule: rule.name, message: path.join(" -> ") };
}

/** dependency-cruiser's JSON report. Throws unless it read files and its exit status matches. */
export function parseCruise(output: Output): Problem[] {
  let json: unknown;
  try {
    json = JSON.parse(output.stdout);
  } catch {
    throw failure("dependency-cruiser", output);
  }
  const parsed = report.safeParse(json);
  if (!parsed.success) throw failure("dependency-cruiser's report could not be read", output);
  const { violations, totalCruised, error } = parsed.data.summary;
  if (totalCruised === 0) throw failure("dependency-cruiser read no files", output);
  const errors = violations.filter(({ rule }) => rule.severity === "error").length;
  // With the JSON reporter it exits with 0 when it finishes, whatever it found.
  if (output.status !== 0 || error !== errors) throw failure("dependency-cruiser", output);
  return violations.map(problemOf);
}

/** The top-level folders and files that hold source, so that a new folder is cruised too. */
async function cruised(root: string): Promise<string[]> {
  const files = (await repoFiles(root)).filter((file) => sourceFile.test(file));
  const tops = files.map((file) => file.split("/")[0] ?? file).filter((top) => top !== ".scratch");
  return [...new Set(tops)].sort();
}

async function findCruise(root = repoRoot): Promise<Problem[]> {
  const args = ["--config", config, "--output-type", "json"];
  const bin = "dependency-cruiser/bin/dependency-cruiser.mjs";
  return parseCruise(await runPackage(bin, [...args, ...(await cruised(root))], root));
}

export const cruiseTool: Tool = { name: "dependency-cruiser", find: () => findCruise() };
