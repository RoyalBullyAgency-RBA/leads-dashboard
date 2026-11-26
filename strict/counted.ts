// A check whose tool has no file of allowed problems of its own: the problems it finds today are
// counted per file and rule in a committed file, and the check fails on any count above that file's
// or above the default branch's. A renamed file takes its counts with it.
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type Counts,
  carry,
  compare,
  formatCounts,
  formatExcess,
  lowest,
  parseCounts,
} from "./counts.ts";
import { type Baseline, defaultBranch, readBaseline } from "./default-branch.ts";
import { readIfPresent, repoRoot } from "./process.ts";

const pruneCommand = "npm run strict:prune";

export type Problem = {
  file: string;
  rule: string;
  line?: number | undefined;
  column?: number | undefined;
  message: string;
};

export type Found = {
  /** What the counts can allow. */
  problems: Problem[];
  /** What nothing can allow, such as a syntax error, which stops the checks that would count. */
  neverAllowed: Problem[];
  /** Problems the tool itself says are not in the file, though no count is above it. */
  unrecorded?: Problem[];
};

export type Tool = {
  name: string;
  /** The file of allowed problems, from the root. */
  file: string;
  /** The file's counts per file and rule. */
  parse: (text: string, source: string) => Counts;
  /** The file's text with each entry of a renamed file at its new path. */
  carry: (text: string | undefined, move: (file: string) => string) => string;
  /** Runs the tool with the carried file. Throws when the tool couldn't run. */
  find: (carried: string) => Promise<Found>;
  /** The file's text with only what is still found, never more than `carried` allows. */
  prune: (carried: string, found: Found) => string;
};

export function countProblems(problems: readonly Problem[]): Counts {
  const counts: Counts = new Map();
  for (const { file, rule } of problems) {
    const perRule = counts.get(file) ?? new Map<string, number>();
    perRule.set(rule, (perRule.get(rule) ?? 0) + 1);
    counts.set(file, perRule);
  }
  return counts;
}

/** A tool whose file is counts.ts's shape. */
export function countedTool(name: string, file: string, find: () => Promise<Found>): Tool {
  const parse = parseCounts;
  return {
    name,
    file,
    parse,
    carry: (text, move) => {
      const counts =
        text === undefined ? new Map<string, Map<string, number>>() : parse(text, file);
      return formatCounts(
        carry(counts, new Map([...counts.keys()].map((f) => [f, move(f)])), () => false),
      );
    },
    find,
    prune: (carried, found) =>
      formatCounts(lowest(parse(carried, file), countProblems(found.problems))),
  };
}

function formatProblem({ file, rule, line, column, message }: Problem): string {
  const place = [file, line, column].filter((part) => part !== undefined).join(":");
  return `${place}  ${rule}  ${message.replaceAll(/\s+/gu, " ")}`;
}

export type Prepared = { carried: string; baseline: Baseline | undefined; unread: string };

async function prepare(tool: Tool, root: string): Promise<Prepared> {
  const committed = readIfPresent(join(root, tool.file));
  let baseline: Baseline | undefined;
  let unread = "";
  try {
    baseline = await readBaseline(tool.file, root, tool.parse);
  } catch (error) {
    unread = error instanceof Error ? error.message : String(error);
  }
  const renames = baseline?.renames ?? new Map<string, string>();
  const move = (file: string) => {
    const target = renames.get(file);
    return target !== undefined && !existsSync(join(root, file)) ? target : file;
  };
  return { carried: tool.carry(committed, move), baseline, unread };
}

export type Verdict = {
  passed: boolean;
  /** The problems not allowed, then what failed, last so that the end of the output has it. */
  lines: string[];
};

/** Compares what the tool finds with the file and the default branch. Never throws. */
export async function check(tool: Tool, root = repoRoot): Promise<Verdict> {
  let found: Found;
  let prepared: Prepared;
  try {
    prepared = await prepare(tool, root);
    found = await tool.find(prepared.carried);
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    return { passed: false, lines: [`${tool.name} could not run, so it can't pass:`, cause] };
  }
  return judge(tool, prepared, found);
}

export function judge(tool: Tool, { carried, baseline, unread }: Prepared, found: Found): Verdict {
  const recorded = tool.parse(carried, tool.file);
  const { exceeded, stale, raised } = compare(
    recorded,
    countProblems(found.problems),
    baseline?.limits,
  );
  const over = new Set(exceeded.map(({ file, rule }) => `${file}\0${rule}`));
  const shown = found.problems.filter(({ file, rule }) => over.has(`${file}\0${rule}`));
  const listed = new Set(shown.map(formatProblem));
  const unrecorded = (found.unrecorded ?? []).filter(
    (problem) => !listed.has(formatProblem(problem)),
  );
  const lines = [...found.neverAllowed, ...shown, ...unrecorded].map(formatProblem);
  const behind = baseline?.behind === true;
  const report = [
    ...formatExcess(`Fewer problems than ${tool.file} allows. Run: ${pruneCommand}`, stale, 8, [
      "recorded",
      "found",
    ]),
    ...formatExcess(
      `${tool.file} allows more than ${defaultBranch} does${behind ? `, which may have fixed them since. Run: git merge ${defaultBranch}` : ". Fix the problems and lower the counts"}`,
      raised,
      10,
    ),
    ...formatExcess(
      `New problems, listed above. Fix them; never add them to ${tool.file}`,
      exceeded,
      20,
    ),
    ...formatUnrecorded(tool, unrecorded),
    ...formatNeverAllowed(found.neverAllowed),
  ];
  if (unread !== "") report.push("", `Can't compare with ${defaultBranch}: ${unread}`);
  const passed = report.length === 0;
  const total = found.problems.length;
  lines.push(
    ...report,
    "",
    passed
      ? `${tool.name} passed: ${String(total)} problems, every one allowed by ${tool.file}.`
      : `${tool.name} failed: ${String(exceeded.length + unrecorded.length + found.neverAllowed.length)} new, ${String(raised.length)} counts raised, ${String(stale.length)} stale.`,
  );
  return { passed, lines };
}

function formatUnrecorded(tool: Tool, problems: Problem[]): string[] {
  if (problems.length === 0) return [];
  const shown = problems.slice(0, 5).map((problem) => `  ${formatProblem(problem)}`);
  return ["", `${tool.name} finds these, which ${tool.file} doesn't record:`, ...shown];
}

function formatNeverAllowed(problems: Problem[]): string[] {
  if (problems.length === 0) return [];
  const shown = problems.slice(0, 5).map((problem) => `  ${formatProblem(problem)}`);
  return ["", "Problems that can never be allowed, listed above:", ...shown];
}

/** Moves renamed files' entries and lowers each count to what is found. Never raises one. */
export async function prune(tool: Tool, root = repoRoot): Promise<string> {
  const prepared = await prepare(tool, root);
  const found = await tool.find(prepared.carried);
  writeFileSync(join(root, tool.file), `${tool.prune(prepared.carried, found)}\n`);
  return `Pruned ${tool.file}.`;
}
