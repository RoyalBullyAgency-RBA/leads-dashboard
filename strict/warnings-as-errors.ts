// Lint fails on what it reports, so a preset's warning is an error too.
import type { Linter } from "eslint";

type Entry = Linter.RuleEntry<unknown[]>;

function asError(entry: Entry): Entry {
  if (entry === "warn" || entry === 1) return "error";
  if (Array.isArray(entry) && (entry[0] === "warn" || entry[0] === 1)) {
    const [, ...options] = entry;
    return ["error", ...options];
  }
  return entry;
}

export function warningsAsErrors(config: Linter.Config): Linter.Config {
  if (config.rules === undefined) return config;
  const rules = Object.entries(config.rules).map(([name, entry]): [string, Entry | undefined] => [
    name,
    entry === undefined ? entry : asError(entry),
  ]);
  return { ...config, rules: Object.fromEntries(rules) };
}
