import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

const main = "c2bb7ccae38042efd6b908dc7af94457b39aa131";
const paths = [
  "relay",
  "supabase/config.toml",
  "supabase/functions",
  "scripts/by-hand.ts",
  "scripts/callsling-copy.ts",
  "scripts/load-callsling-history.mjs",
];

test("the integration candidate retains main's ingestion implementation", () => {
  const files = execFileSync("git", ["ls-tree", "-r", "--name-only", main, ...paths], {
    encoding: "utf8",
  });
  for (const file of files.trim().split("\n")) {
    if (file.includes("staff-add")) continue;
    assert.deepEqual(readFileSync(file), execFileSync("git", ["show", main + ":" + file]), file);
  }
});
