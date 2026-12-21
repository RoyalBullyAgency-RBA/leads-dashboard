// What the scripts run by hand use to read settings and ask at the terminal.
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";

/** The `NAME=value` lines of an env file, or none when it can't be read. */
export function readEnv(file: string): Record<string, string> {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return {};
  }
  return Object.fromEntries(
    text.split(/\r?\n/u).flatMap((line) => {
      const [, name, value] = /^\s*([A-Z_]+)\s*=\s*"?([^"]*)"?\s*$/u.exec(line) ?? [];
      return name === undefined || value === undefined ? [] : [[name, value]];
    }),
  );
}

/** The trimmed answer typed at the terminal. A hidden answer isn't shown as it's typed. */
export function ask(question: string, { hidden = false }: { hidden?: boolean } = {}) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) {
    // readline's undocumented hook for echoing: only the question is shown, not what's typed.
    Object.assign(rl, {
      _writeToOutput: (text: string) => {
        if (text.includes(question)) process.stdout.write(text);
      },
    });
  }
  return new Promise<string>((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer.trim());
    });
  });
}
