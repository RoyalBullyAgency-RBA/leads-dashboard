import { join } from "node:path";
import { z } from "zod";
import type { Counts } from "./counts.ts";
import { failure, repoPath, repoRoot, run } from "./process.ts";

/** ESLint's own file of allowed problems, which it reads by default. */
export const suppressionsFile = "eslint-suppressions.json";
export const pruneCommand = "npm run lint:prune";

export type Linted = {
  /** Every problem per file and rule, allowed or not. */
  found: Counts;
  /** What the suppressions don't cover, problems without a rule among them. */
  messages: { file: string; message: Message }[];
  /** Every file ESLint linted. */
  files: Set<string>;
};

const lintMessage = z.object({
  ruleId: z.string().nullable(),
  message: z.string(),
  // A parsing error, such as for a file in no TypeScript project, has no place.
  line: z.number().optional(),
  column: z.number().optional(),
});
type Message = z.infer<typeof lintMessage>;

/** The part of ESLint's JSON report that lint reads. */
const report = z.array(
  z.object({
    filePath: z.string(),
    messages: z.array(lintMessage),
    suppressedMessages: z.array(lintMessage),
  }),
);

/** Runs ESLint on the repo with `suppressions`, a file in the shape of its suppressions file. */
export async function eslint(suppressions: string, { prune = false } = {}): Promise<Linted> {
  const output = await run(process.execPath, [
    join(repoRoot, "node_modules/eslint/bin/eslint.js"),
    ...["--format", "json", "--no-warn-ignored"],
    // Threads: lint outlasts every other strict check, and runs alone once they finish.
    ...["--concurrency", "auto"],
    ...["--suppressions-location", suppressions, "--pass-on-unpruned-suppressions"],
    ...(prune ? ["--prune-suppressions"] : []),
    ".",
  ]);
  // 1 means it found problems; anything else but 0 means it didn't finish.
  if (output.status !== 0 && output.status !== 1) throw failure("ESLint", output);
  let json: unknown;
  try {
    json = JSON.parse(output.stdout);
  } catch {
    throw failure("ESLint", output);
  }
  const parsed = report.safeParse(json);
  if (!parsed.success) throw failure("ESLint", output);

  const found: Counts = new Map();
  const messages: Linted["messages"] = [];
  const files = new Set<string>();
  for (const { filePath, messages: shown, suppressedMessages } of parsed.data) {
    const file = repoPath(filePath);
    files.add(file);
    const perRule = new Map<string, number>();
    for (const { ruleId } of [...shown, ...suppressedMessages]) {
      if (ruleId !== null) perRule.set(ruleId, (perRule.get(ruleId) ?? 0) + 1);
    }
    if (perRule.size > 0) found.set(file, perRule);
    for (const message of shown) messages.push({ file, message });
  }
  return { found, messages, files };
}
