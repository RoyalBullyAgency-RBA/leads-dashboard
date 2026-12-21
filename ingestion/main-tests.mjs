import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { candidate, filesAtMain, main, sandbox } from "./reference.mjs";

const cwd = sandbox();
const run = (command, ...args) => execFileSync(command, args, { cwd, stdio: "inherit" });
try {
  candidate(cwd);
  const files = filesAtMain("src/test", "scripts", "supabase/migrations").filter(
    (file) =>
      /^src\/test\/((callsling-.*|health-check-now|edge-.*)\.test|defined|matchers)\.ts$/.test(
        file,
      ) ||
      /^scripts\/(by-hand\.test|callsling-copy\.test|check-migrations)\.ts$/.test(file) ||
      file.startsWith("supabase/migrations/"),
  );
  // The mixed edge suite also exercises staff creation, only in this sandbox.
  files.push("supabase/functions/_shared/staff-add.ts");
  execFileSync(
    "git",
    ["--work-tree", cwd, "restore", "--source", main, "--worktree", "--", ...files],
    {
      env: { ...process.env, GIT_INDEX_FILE: resolve(cwd, "index") },
    },
  );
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
