// tsc on every project, with what stops it checking types: a syntax or config error, and a file in
// no project.
import { isAbsolute } from "node:path";
import { generatedFiles } from "./generated.ts";
import { type Output, failure, repoFiles, repoPath, repoRoot, runPackage } from "./process.ts";
import type { Problem, Tool } from "./tool.ts";

const projects = [
  "tsconfig.json",
  "tsconfig.e2e.json",
  "tsconfig.node.json",
  "tsconfig.functions.json",
];

const diagnostic = /^(.+)\((\d+),(\d+)\): error (TS\d+): (.*)$/u;
const global = /^error (TS\d+): (.*)$/u;
/** What tsc reads as JavaScript or TypeScript. */
export const sourceFile = /[.]([cm]?[jt]s|[jt]sx)$/u;

export type Parsed = { problems: Problem[]; files: string[] };

/**
 * tsc's output with `--pretty false`: one line per error, the lines of its message indented below
 * it, and with `--listFiles` the path of every file it read. Throws on anything else, and when the
 * exit status doesn't match the errors, so a tsc that couldn't run never counts as clean.
 */
export function parseTsc(project: string, output: Output, root = repoRoot): Parsed {
  const problems: Problem[] = [];
  const files: string[] = [];
  for (const line of output.stdout.split(/\r?\n/u)) {
    const [, file, row, column, rule, message] = diagnostic.exec(line) ?? [];
    const [, globalRule, globalMessage] = global.exec(line) ?? [];
    const last = problems.at(-1);
    if (file !== undefined && rule !== undefined && message !== undefined) {
      const at = { line: Number(row), column: Number(column) };
      problems.push({ file: repoPath(file, root), rule, message, ...at });
    } else if (globalRule !== undefined && globalMessage !== undefined) {
      problems.push({ file: project, rule: globalRule, message: globalMessage });
    } else if (/^\s+\S/u.test(line) && last !== undefined) {
      last.message += ` ${line.trim()}`;
    } else if (isAbsolute(line)) {
      files.push(repoPath(line, root));
    } else if (line.trim() !== "") {
      throw failure(`tsc -p ${project} printed a line it shouldn't have: ${line}`, output);
    }
  }
  // 1 and 2 mean it found errors.
  const reported = output.status === 1 || output.status === 2;
  if (!(output.status === 0 && problems.length === 0) && !(reported && problems.length > 0)) {
    throw failure(`tsc -p ${project}`, output);
  }
  return { problems, files };
}

const key = ({ file, line, column, rule, message }: Problem) =>
  [file, line, column, rule, message].join("\0");

/** A file in two projects, or an error found with and without --noCheck, is listed once. */
function unique(problems: Problem[]): Problem[] {
  return [...new Map(problems.map((problem) => [key(problem), problem])).values()];
}

/** Every file tsc reads that isn't generated is in a project. */
export function outsideProjects(files: string[], inProjects: Set<string>): Problem[] {
  return files
    .filter((file) => sourceFile.test(file) && !generatedFiles.includes(file))
    .filter((file) => !inProjects.has(file))
    .map((file) => ({
      file,
      rule: "no-project",
      message: "No tsconfig includes it, so nothing checks its types. Add it to one.",
    }));
}

async function findTsc(root = repoRoot): Promise<Problem[]> {
  const tsc = (args: string[]) => runPackage("typescript/bin/tsc", args, root);
  const runs = projects.map((project) => {
    const args = ["-p", project, "--pretty", "false"];
    // With --noCheck tsc reports only what stops it checking types: syntax and config errors.
    return Promise.all([tsc([...args, "--noCheck", "--listFiles"]), tsc(args)]);
  });
  const [outputs, files] = await Promise.all([Promise.all(runs), repoFiles(root)]);
  const problems: Problem[] = [];
  const inProjects = new Set<string>();
  for (const [index, [blocking, checked]] of outputs.entries()) {
    const project = projects[index] ?? "";
    const parsedBlocking = parseTsc(project, blocking, root);
    for (const file of parsedBlocking.files) inProjects.add(file);
    problems.push(...parsedBlocking.problems, ...parseTsc(project, checked, root).problems);
  }
  problems.push(...outsideProjects(files, inProjects));
  return unique(problems);
}

export const tscTool: Tool = { name: "tsc", find: () => findTsc() };
