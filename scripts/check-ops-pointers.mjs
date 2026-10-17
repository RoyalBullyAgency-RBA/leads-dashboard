// Lists every `../royal-bully-ops/...` path in this repo's agent docs that no longer exists,
// so a pointer is fixed when its target moves (docs/agents/ops-dependencies.md).
// Exits 0 with a note when royal-bully-ops isn't cloned alongside this repo.
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ops = resolve(root, "../royal-bully-ops");
const files = ["AGENTS.md", "GLOSSARY.md", "docs/agents/ops-dependencies.md"];

if (!existsSync(ops)) {
  console.log("check-ops-pointers: ../royal-bully-ops not found; skipped.");
  process.exit(0);
}

const missing = [];
for (const file of files) {
  const text = readFileSync(resolve(root, file), "utf8");
  for (const [, path] of text.matchAll(/`(\.\.\/royal-bully-ops\/[^`\s]+)`/g)) {
    if (!existsSync(resolve(root, path))) missing.push(`${file}: ${path}`);
  }
}

if (missing.length) {
  console.error("check-ops-pointers: these targets no longer exist; fix the pointer:");
  for (const m of missing) console.error(`  ${m}`);
  process.exit(1);
}
console.log("check-ops-pointers: every pointer resolves.");
