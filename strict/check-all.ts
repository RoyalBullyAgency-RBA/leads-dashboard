// The one check: install, strict, the strict-tooling tests, migrations, build, unit tests and
// browser tests, in order (strict/parts.ts), stopping at the first failure. A part that has a pass
// for exactly the same inputs is skipped, and only the orchestrator's run records passes
// (strict/passes.ts).
// Usage: npm run check
import { parts } from "./parts.ts";
import { anyUnclaimed, runParts } from "./run-parts.ts";

if (process.argv.length > 2) {
  console.error("npm run check takes no arguments: it always checks the whole repo.");
  process.exit(2);
}

if ((await anyUnclaimed(parts)) || !(await runParts(parts))) process.exit(1);
