// Usage: npm run proof -- <image or folder>...
// Pushes the screenshots to the branch `proof` and prints Markdown for a PR that shows them.
import { publishProof } from "./publish-proof.ts";

const paths = process.argv.slice(2);
if (paths.length === 0) {
  console.error("Name the screenshots to publish: npm run proof -- test-results/screens");
  process.exit(2);
}
// npm runs scripts from the repo root; the paths are from where it was run.
console.log(publishProof(process.env["INIT_CWD"] ?? process.cwd(), paths).markdown);
