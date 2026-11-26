// Moves the entries of renamed files in eslint-suppressions.json to their new paths, and lowers
// each count to what ESLint finds. It never raises a count.
// Usage: npm run lint:prune
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { carry, formatCounts, parseCounts } from "./counts.ts";
import { readBaseline } from "./default-branch.ts";
import { eslint, suppressionsFile } from "./eslint.ts";
import { readIfPresent, repoRoot } from "./process.ts";

if (process.argv.length > 2) {
  console.error("npm run lint:prune takes no arguments: it always prunes the whole file.");
  process.exit(2);
}

const json = readIfPresent(join(repoRoot, suppressionsFile));
if (json === undefined) throw new Error(`${suppressionsFile} is missing.`);
const committed = parseCounts(json, suppressionsFile);
const { renames } = await readBaseline(suppressionsFile);
const exists = (file: string) => existsSync(join(repoRoot, file));
for (const [old, now] of renames) {
  if (committed.has(old) && !exists(old)) console.log(`${old} is now ${now}`);
}

const directory = mkdtempSync(join(tmpdir(), "strict-prune-"));
try {
  const copy = join(directory, suppressionsFile);
  writeFileSync(copy, formatCounts(carry(committed, renames, exists)));
  const { files } = await eslint(copy, { prune: true });
  const pruned = parseCounts(readIfPresent(copy) ?? "{}", "the pruned copy");
  // ESLint keeps the entries of files it no longer lints.
  for (const file of pruned.keys()) if (!files.has(file)) pruned.delete(file);
  writeFileSync(join(repoRoot, suppressionsFile), formatCounts(pruned));
  console.log(`Pruned ${suppressionsFile}. Commit it.`);
} finally {
  rmSync(directory, { recursive: true, force: true });
}
