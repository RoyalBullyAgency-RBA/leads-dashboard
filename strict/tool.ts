// A strict check: a tool that lists the problems it finds. It passes only when it finds none.

export type Problem = {
  file: string;
  rule: string;
  line?: number | undefined;
  column?: number | undefined;
  message: string;
};

export type Tool = {
  name: string;
  /** Runs the tool. Throws when it couldn't run, so a tool that didn't run never passes. */
  find: () => Promise<Problem[]>;
};

export type Verdict = {
  passed: boolean;
  /** Each problem, then what failed, last so that the end of the output has it. */
  lines: string[];
};

function formatProblem({ file, rule, line, column, message }: Problem): string {
  const place = [file, line, column].filter((part) => part !== undefined).join(":");
  return `${place}  ${rule}  ${message.replaceAll(/\s+/gu, " ")}`;
}

/** Fails on any problem. */
export function judge(name: string, problems: readonly Problem[]): Verdict {
  const passed = problems.length === 0;
  return {
    passed,
    lines: [
      ...problems.map(formatProblem),
      "",
      passed
        ? `${name} passed: no problems.`
        : `${name} failed: ${problems.length === 1 ? "1 problem" : `${String(problems.length)} problems`}, listed above. Fix them.`,
    ],
  };
}

/** Runs the tool and judges what it finds. Never throws. */
export async function check(tool: Tool): Promise<Verdict> {
  let problems: Problem[];
  try {
    problems = await tool.find();
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    return { passed: false, lines: [`${tool.name} could not run, so it can't pass:`, cause] };
  }
  return judge(tool.name, problems);
}
