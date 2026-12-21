import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { candidate, filesAtMain, restore, sandbox } from "./reference.mjs";

const cwd = sandbox();
const run = (command, ...args) => execFileSync(command, args, { cwd, stdio: "inherit" });
try {
  candidate(cwd);
  for (const file of filesAtMain("src/test", "scripts", "supabase/migrations")) {
    if (
      /^src\/test\/(callsling-.*\.test|health-check-now\.test|edge-rows\.test|defined|matchers)\.ts$/.test(
        file,
      ) ||
      /^scripts\/(by-hand\.test|callsling-copy\.test|check-migrations)\.ts$/.test(file) ||
      file.startsWith("supabase/migrations/")
    )
      restore(cwd, file);
  }
  writeFileSync(
    resolve(cwd, "package.json"),
    JSON.stringify({
      private: true,
      type: "module",
      dependencies: { "@electric-sql/pglite": "0.4.6", zod: "3.25.76" },
    }),
  );
  run("bun", "install", "--ignore-scripts");
  run(process.execPath, "scripts/check-migrations.ts");
  mkdirSync(resolve(cwd, "activity"));
  for (const file of readdirSync("supabase/migrations").filter((name) =>
    /_(activity_.*|webhook_tracking_numbers)\.sql$/.test(name),
  ))
    copyFileSync("supabase/migrations/" + file, resolve(cwd, "activity", file));
  copyFileSync("ingestion/continuity.mjs", resolve(cwd, "continuity.mjs"));
  run(process.execPath, "continuity.mjs");
  writeFileSync(resolve(cwd, "vitest.config.mjs"), "export default {test:{environment:'node'}}");
  run(
    process.execPath,
    resolve("node_modules/vitest/vitest.mjs"),
    "run",
    "--config",
    "vitest.config.mjs",
  );
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
