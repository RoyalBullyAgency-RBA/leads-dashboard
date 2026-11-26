// ESLint on the whole repo. It allows the problems in eslint-suppressions.json, and fails when a
// count there is higher than on the default branch or than lint finds.
// Usage: npm run lint
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Counts, carry, compare, formatCounts, formatExcess, parseCounts } from "./counts.ts";
import { type Baseline, defaultBranch, readBaseline } from "./default-branch.ts";
import { eslint, pruneCommand, suppressionsFile } from "./eslint.ts";
import { readIfPresent, repoRoot } from "./process.ts";

if (process.argv.length > 2) {
  console.error("npm run lint takes no arguments: it always lints the whole repo.");
  process.exit(2);
}

const json = readIfPresent(join(repoRoot, suppressionsFile));
const committed: Counts =
  json === undefined ? new Map<string, Map<string, number>>() : parseCounts(json, suppressionsFile);

let baseline: Baseline | undefined;
let unread = "";
try {
  baseline = await readBaseline(suppressionsFile);
} catch (error) {
  unread = error instanceof Error ? error.message : String(error);
}

const recorded = carry(committed, baseline?.renames ?? new Map<string, string>(), (file) =>
  existsSync(join(repoRoot, file)),
);
const directory = mkdtempSync(join(tmpdir(), "strict-lint-"));
const suppressions = join(directory, suppressionsFile);
writeFileSync(suppressions, formatCounts(recorded));
const linted = await eslint(suppressions).finally(() => {
  rmSync(directory, { recursive: true, force: true });
});

for (const { file, message } of linted.messages) {
  const place = [file, message.line, message.column].filter((part) => part !== undefined).join(":");
  const text = message.message.replaceAll(/\s+/gu, " ");
  console.log(`${place}  ${message.ruleId ?? "eslint"}  ${text}`);
}

const { exceeded, stale, raised } = compare(recorded, linted.found, baseline?.limits);
const noRule = linted.messages.filter(({ message }) => message.ruleId === null).length;
const report = [
  ...formatExcess(
    `Fewer problems than ${suppressionsFile} allows. Run: ${pruneCommand}`,
    stale,
    8,
    ["recorded", "found"],
  ),
  ...formatExcess(
    `${suppressionsFile} allows more than ${defaultBranch} does${baseline?.behind === true ? `, which may have fixed them since. Run: git merge ${defaultBranch}` : ". Fix the problems and lower the counts"}`,
    raised,
    10,
  ),
  ...formatExcess("New problems, listed above. Fix them; never add them to the file", exceeded, 20),
];
if (noRule > 0) {
  report.push("", `${String(noRule)} problems have no rule and can never be allowed.`);
}
if (unread !== "") report.push("", `Can't compare with ${defaultBranch}: ${unread}`);

const failed = report.length > 0;
console.log(report.join("\n"));
console.log(
  failed
    ? `\nLint failed: ${String(linted.messages.length)} problems not allowed, ${String(raised.length)} counts raised, ${String(stale.length)} stale.`
    : `\nLint passed: ${String(linted.files.size)} files, every problem allowed by ${suppressionsFile}.`,
);
process.exitCode = failed ? 1 : 0;
