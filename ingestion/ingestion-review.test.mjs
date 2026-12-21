import { execFileSync } from "node:child_process";
import { test } from "node:test";
import assert from "node:assert/strict";

test("the isolated main suite includes ingestion cases from the mixed edge function suite", () => {
  const collected = execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `
    import cp from "node:child_process";
    import { syncBuiltinESMExports } from "node:module";
    const run = cp.execFileSync;
    cp.execFileSync = (cmd, args, options) => {
      if (cmd === "git") return run(cmd, args, options);
      if (args[0]?.endsWith("vitest.mjs")) {
        const output = run(cmd, [args[0], "list", ...args.slice(2)], {
          cwd: options.cwd, encoding: "utf8"
        });
        process.stdout.write(output);
      }
    };
    syncBuiltinESMExports();
    await import("./ingestion/main-tests.mjs");
  `,
    ],
    { encoding: "utf8" },
  );
  assert.ok(collected.includes("accepts the signature in upper-case hex"));
  const cases = [
    "treats a blank X-Signature as missing",
    "stores nothing and counts zero",
    "doesn't count as a rate limit, so the page fails on what it lacks",
  ];
  assert.deepEqual(
    cases.filter((name) => !collected.includes(name)),
    [],
  );
});
