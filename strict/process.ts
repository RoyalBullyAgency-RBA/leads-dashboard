import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative, resolve } from "node:path";
import { trace } from "./trace.ts";

export type Output = { status: number | null; stdout: string; stderr: string };

export const repoRoot = resolve(import.meta.dirname, "..");

/** The path from the root of the repo, with forward slashes, as ESLint's suppressions file has it. */
export function repoPath(path: string, root = repoRoot): string {
  return relative(root, resolve(root, path)).replaceAll("\\", "/");
}

export function run(
  command: string,
  args: string[],
  { cwd = repoRoot, env = process.env }: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): Promise<Output> {
  // git reads the repo many times on purpose, each with other arguments; the tools are what may
  // repeat work. A file in a fresh temporary folder would make two same runs look different.
  if (command !== "git") {
    const shown = (part: string) => {
      if (resolve(part) !== part) return part;
      if (part.startsWith(tmpdir())) return `<temp>/${basename(part)}`;
      return part.startsWith(repoRoot) ? relative(repoRoot, part).replaceAll("\\", "/") : part;
    };
    trace([command === process.execPath ? "node" : command, ...args].map(shown).join(" "));
  }
  return new Promise((done, fail) => {
    const child = spawn(command, args, { cwd, env: { ...env, NO_COLOR: "1", FORCE_COLOR: "0" } });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: unknown) => (stdout += String(chunk)));
    child.stderr.setEncoding("utf8").on("data", (chunk: unknown) => (stderr += String(chunk)));
    child.on("error", fail);
    child.on("close", (status) => {
      done({ status, stdout, stderr });
    });
  });
}

/** The end of the output, where the cause of a failure is. */
export function failure(what: string, { status, stdout, stderr }: Output): Error {
  const end = `${stdout}\n${stderr}`.trim().split("\n").slice(-20).join("\n");
  return new Error(`${what} exited with ${String(status)}:\n${end}`);
}

export function readIfPresent(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

/** A package's own script, run with this Node, as `node_modules/.bin` differs per package manager. */
export function runPackage(bin: string, args: string[], root = repoRoot): Promise<Output> {
  return run(process.execPath, [join(root, "node_modules", bin), ...args], { cwd: root });
}

/**
 * Every file on disk git has or would add, from the root: tracked, and untracked but not ignored.
 * A tracked file deleted or moved without git is left out, as git still lists it until staged.
 */
export async function repoFiles(root = repoRoot): Promise<string[]> {
  const args = ["ls-files", "-z", "--cached", "--others", "--exclude-standard"];
  const output = await run("git", args, { cwd: root });
  if (output.status !== 0) throw failure("git ls-files", output);
  return output.stdout.split("\0").filter((file) => file !== "" && existsSync(join(root, file)));
}
