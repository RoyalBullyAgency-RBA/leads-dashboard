// deno check and deno lint on the edge functions, with the Deno that Supabase's runtime matches
// and the types of generated/deno-2.1.4.d.ts. A file Deno can't parse is never allowed.
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { type Found, type Problem, countedTool } from "./counted.ts";
import { denoVersion } from "./deno-version.ts";
import { type Output, failure, repoPath, repoRoot, run } from "./process.ts";

const functions = "supabase/functions";
const config = "strict/deno.json";

/** Bun fetches the pinned Deno once and keeps it; bun is a binary on every OS, unlike npx. */
function deno(args: string[], root: string): Promise<Output> {
  return run("bun", ["x", `deno@${denoVersion}`, ...args], { cwd: root });
}

function pathOf(location: string, root: string): string {
  return repoPath(location.startsWith("file:") ? fileURLToPath(location) : location, root);
}

const typeError = /^(?:error: )?(TS\d+) \[ERROR\]: (.*)$/u;
const at = /^ {4}at (file:\S+):(\d+):(\d+)$/u;

/**
 * deno check's errors: `TS1234 [ERROR]: message`, the code, then `    at file:///…:line:column`.
 * Any other `error:` is one that stops the check, such as a module it can't parse or resolve.
 */
export function parseDenoCheck(output: Output, root = repoRoot): Found {
  const text = `${output.stderr}\n${output.stdout}`;
  const problems: Problem[] = [];
  const neverAllowed: Problem[] = [];
  let open: { rule: string; message: string } | undefined;
  for (const line of text.split(/\r?\n/u)) {
    const [, rule, message] = typeError.exec(line) ?? [];
    const [, url, row, column] = at.exec(line) ?? [];
    if (rule !== undefined && message !== undefined) {
      open = { rule, message };
    } else if (url !== undefined && open !== undefined) {
      const place = { line: Number(row), column: Number(column) };
      problems.push({ file: pathOf(url, root), ...open, ...place });
      open = undefined;
    } else if (line.startsWith("error: ")) {
      neverAllowed.push({ file: functions, rule: "deno-check", message: line.slice(7) });
    }
  }
  const found = Number(/^Found (\d+) errors?/mu.exec(text)?.[1] ?? problems.length);
  if (found !== problems.length || open !== undefined) {
    throw failure(
      `deno check found ${String(found)} errors, read ${String(problems.length)}`,
      output,
    );
  }
  const reported = output.status === 1 && problems.length + neverAllowed.length > 0;
  if (!(output.status === 0 && problems.length === 0) && !reported) {
    throw failure("deno check", output);
  }
  return { problems, neverAllowed };
}

const lintReport = z.object({
  diagnostics: z.array(
    z.object({
      filename: z.string(),
      range: z.object({ start: z.object({ line: z.number(), col: z.number() }) }),
      message: z.string(),
      code: z.string(),
    }),
  ),
  errors: z.array(z.object({ file_path: z.string(), message: z.string() })),
});

/** deno lint's JSON report. A file it can't parse is in `errors`. */
export function parseDenoLint(output: Output, root = repoRoot): Found {
  let json: unknown;
  try {
    json = JSON.parse(output.stdout);
  } catch {
    throw failure("deno lint", output);
  }
  const parsed = lintReport.safeParse(json);
  if (!parsed.success) throw failure("deno lint's report could not be read", output);
  const { diagnostics, errors } = parsed.data;
  const problems = diagnostics.map(({ filename, range, message, code }) => ({
    file: pathOf(filename, root),
    rule: code,
    line: range.start.line,
    column: range.start.col + 1,
    message,
  }));
  const neverAllowed = errors.map(({ file_path: file, message }) => ({
    file: pathOf(file, root),
    rule: "deno-lint-parse",
    message,
  }));
  const reported = output.status === 1 && problems.length + neverAllowed.length > 0;
  if (!(output.status === 0 && problems.length + neverAllowed.length === 0) && !reported) {
    throw failure("deno lint", output);
  }
  return { problems, neverAllowed };
}

async function findDeno(root = repoRoot): Promise<Found> {
  const [version, checked, linted] = await Promise.all([
    deno(["--version"], root),
    deno(["check", "--config", config, functions], root),
    deno(["lint", "--config", config, "--json", functions], root),
  ]);
  if (version.status !== 0 || !version.stdout.startsWith(`deno ${denoVersion} `)) {
    throw failure(`bun x deno@${denoVersion} --version`, version);
  }
  const check = parseDenoCheck(checked, root);
  const lint = parseDenoLint(linted, root);
  return {
    problems: [...check.problems, ...lint.problems],
    neverAllowed: [...check.neverAllowed, ...lint.neverAllowed],
  };
}

export const denoTool = countedTool("deno", "strict/deno-counts.json", () => findDeno());
