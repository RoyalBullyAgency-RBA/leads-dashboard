// ESLint on the whole repo, Prettier included. A problem it suppresses, such as one a suppressions
// file lists, is still a problem.
import { join } from "node:path";
import { z } from "zod";
import { type Output, failure, repoPath, repoRoot, run } from "./process.ts";
import type { Problem, Tool } from "./tool.ts";

const lintMessage = z.object({
  ruleId: z.string().nullable(),
  message: z.string(),
  // A parsing error, such as for a file in no TypeScript project, has no place.
  line: z.number().optional(),
  column: z.number().optional(),
});

/** The part of ESLint's JSON report that lint reads. */
const report = z.array(
  z.object({
    filePath: z.string(),
    messages: z.array(lintMessage),
    suppressedMessages: z.array(lintMessage).optional(),
  }),
);

/** ESLint's JSON report. Throws unless it ran to the end: 1 means it found problems. */
export function parseEslint(output: Output, root = repoRoot): Problem[] {
  if (output.status !== 0 && output.status !== 1) throw failure("ESLint", output);
  let json: unknown;
  try {
    json = JSON.parse(output.stdout);
  } catch {
    throw failure("ESLint", output);
  }
  const parsed = report.safeParse(json);
  if (!parsed.success) throw failure("ESLint's report could not be read", output);
  const problems = parsed.data.flatMap(({ filePath, messages, suppressedMessages = [] }) =>
    [...messages, ...suppressedMessages].map(({ ruleId, message, line, column }) => ({
      file: repoPath(filePath, root),
      // A message without a rule is one that stops ESLint reading the file.
      rule: ruleId ?? "eslint",
      line,
      column,
      message,
    })),
  );
  // It exits with 0 on warnings and suppressed problems, which are still problems.
  if (output.status === 1 && problems.length === 0) throw failure("ESLint", output);
  return problems;
}

async function findEslint(root = repoRoot): Promise<Problem[]> {
  const output = await run(process.execPath, [
    join(root, "node_modules/eslint/bin/eslint.js"),
    ...["--format", "json", "--no-warn-ignored"],
    // Threads: lint outlasts every other strict check, and runs alone once they finish.
    ...["--concurrency", "auto"],
    ".",
  ]);
  return parseEslint(output, root);
}

export const eslintTool: Tool = { name: "eslint", find: () => findEslint() };
