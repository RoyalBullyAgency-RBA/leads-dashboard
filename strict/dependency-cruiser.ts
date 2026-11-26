// dependency-cruiser with strict/dependency-cruiser.config.ts. It allows the violations in its own
// known-violations file, which `depcruise --output-type baseline` writes, and fails on any other.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import type { Tool, Found, Problem } from "./counted.ts";
import { countProblems } from "./counted.ts";
import { type Output, failure, repoFiles, repoRoot, runPackage } from "./process.ts";
import { sourceFile } from "./tsc.ts";

const knownFile = "strict/dependency-cruiser-known.json";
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
const violations = z.array(violation);

const report = z.object({
  summary: z.object({ violations, totalCruised: z.number(), error: z.number() }),
});

/** One problem per violation, under the file it starts from, with its path as the message. */
function problemOf({ from, to, rule, cycle }: Violation): Problem {
  const path = cycle === undefined ? [from, to] : [from, ...cycle.map(({ name }) => name)];
  return { file: from, rule: rule.name, message: path.join(" -> ") };
}

const key = ({ file, rule, message }: Problem) => [file, rule, message].join("\0");

function parseKnown(text: string, source: string): Violation[] {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new Error(`${source} is not JSON: ${String(error)}`, { cause: error });
  }
  const parsed = violations.safeParse(json);
  if (!parsed.success) throw new Error(`${source} is not a list of violations`);
  return parsed.data;
}

const format = (known: Violation[]) => JSON.stringify(known, null, 2);

/** dependency-cruiser's JSON report. Throws unless it read files and its exit status matches. */
export function parseCruise(output: Output): Found {
  let json: unknown;
  try {
    json = JSON.parse(output.stdout);
  } catch {
    throw failure("dependency-cruiser", output);
  }
  const parsed = report.safeParse(json);
  if (!parsed.success) throw failure("dependency-cruiser's report could not be read", output);
  const { violations: found, totalCruised, error } = parsed.data.summary;
  if (totalCruised === 0) throw failure("dependency-cruiser read no files", output);
  // --ignore-known gives what the file has the severity "ignore".
  const unrecorded = found.filter(({ rule }) => rule.severity !== "ignore").map(problemOf);
  // With the JSON reporter it exits with 0 when it finishes, whatever it found.
  if (output.status !== 0 || error !== unrecorded.length)
    throw failure("dependency-cruiser", output);
  return { problems: found.map(problemOf), neverAllowed: [], unrecorded };
}

/** The top-level folders and files that hold source, so that a new folder is cruised too. */
async function cruised(root: string): Promise<string[]> {
  const files = (await repoFiles(root)).filter((file) => sourceFile.test(file));
  const tops = files.map((file) => file.split("/")[0] ?? file).filter((top) => top !== ".scratch");
  return [...new Set(tops)].sort();
}

async function findCruise(known: string, root = repoRoot): Promise<Found> {
  const directory = mkdtempSync(join(tmpdir(), "strict-cruise-"));
  try {
    const knownCopy = join(directory, "known.json");
    writeFileSync(knownCopy, known);
    const args = ["--config", config, "--output-type", "json", "--ignore-known", knownCopy];
    const bin = "dependency-cruiser/bin/dependency-cruiser.mjs";
    return parseCruise(await runPackage(bin, [...args, ...(await cruised(root))], root));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export const cruiseTool: Tool = {
  name: "dependency-cruiser",
  file: knownFile,
  parse: (text, source) => countProblems(parseKnown(text, source).map(problemOf)),
  carry: (text, move) => {
    const known = text === undefined ? [] : parseKnown(text, knownFile);
    return format(
      known.map(({ from, to, cycle, ...rest }) => ({
        ...rest,
        from: move(from),
        to: move(to),
        ...(cycle === undefined
          ? {}
          : { cycle: cycle.map(({ name, ...step }) => ({ ...step, name: move(name) })) }),
      })),
    );
  },
  find: (carried) => findCruise(carried),
  prune: (carried, found) => {
    const left = new Map<string, number>();
    for (const problem of found.problems) left.set(key(problem), (left.get(key(problem)) ?? 0) + 1);
    const kept = parseKnown(carried, knownFile).filter((entry) => {
      const count = left.get(key(problemOf(entry))) ?? 0;
      left.set(key(problemOf(entry)), count - 1);
      return count > 0;
    });
    return format(kept);
  },
};
