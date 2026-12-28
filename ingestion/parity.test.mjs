import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync, rmSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { filesAtMain, original, restore, sandbox } from "./reference.mjs";
import * as candidate from "../supabase/functions/_shared/callsling-sync.ts";

test("the integration candidate retains main's ingestion implementation", () => {
  for (const file of filesAtMain(
    "relay",
    "supabase/config.toml",
    "supabase/functions",
    "scripts/by-hand.ts",
    "scripts/callsling-copy.ts",
    "scripts/load-callsling-history.mjs",
  )) {
    if (!file.includes("staff-add")) assert.deepEqual(readFileSync(file), original(file), file);
  }
});

async function trace(sync, code) {
  let clock = Date.parse("2026-10-22T15:00:00Z");
  let state = sync.emptySyncState();
  const requests = [];
  const deps = {
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
    save: async () => {},
    store: async (rows) => rows.length,
    call: async (endpoint, body) => {
      requests.push({ endpoint, body, clock });
      if (requests.length === 2)
        return { kind: "answered", status: 429, body: JSON.stringify({ code, message: "paused" }) };
      return {
        kind: "answered",
        status: 200,
        body: JSON.stringify({
          status: "success",
          data: { calls: [{ call_id: body.page }], total_pages: 30 },
        }),
      };
    },
  };
  async function run(outcome, count) {
    const before = requests.length;
    const result = await sync.runSync(state, deps);
    assert.equal(result.outcome, outcome);
    assert.equal(requests.length - before, count);
    state = sync.syncStateOf(structuredClone(sync.syncColumnsOf(result.state)));
  }
  await run("rate-limited", 2);
  clock += 599999;
  await run("waiting", 0);
  clock++;
  await run("out-of-time", 9);
  assert.deepEqual(requests[2].body, requests[1].body);
  assert.equal(requests[2].body.page, 2);
  assert.equal(state.recent.next.page, 11);
  return requests;
}

test("both throttles preserve the cursor, the full pause and main's exact request log", async () => {
  const root = sandbox();
  try {
    for (const file of filesAtMain("supabase/functions/_shared")) restore(root, file);
    const baseline = await import(
      pathToFileURL(resolve(root, "supabase/functions/_shared/callsling-sync.ts")).href
    );
    for (const code of [1013, 1014])
      assert.deepEqual(await trace(candidate, code), await trace(baseline, code));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("main owns exactly the existing four job schedules", () => {
  const jobs = filesAtMain("supabase/migrations")
    .filter((file) => file.endsWith("_timer.sql"))
    .flatMap((file) =>
      [
        ...original(file)
          .toString()
          .matchAll(/cron\.schedule\(\s*'([^']+)',\s*'([^']+)'/g),
      ].map((match) => match.slice(1)),
    );
  assert.deepEqual(jobs, [
    ["callsling-sync", "*/15 * * * *"],
    ["callsling-recordings", "*/5 * * * *"],
    ["health-check", "*/5 * * * *"],
    ["callsling-fill-in", "7 * * * *"],
  ]);
});

// Include server actions and their helpers. Stored activity and private bucket
// reads are allowed. Even Health's manual check can spend a provider request.
test("keeps provider work and polling out of dashboard actions", () => {
  const provider =
    /callsling-(sync|recordings|history-load|webhook)\b|health-check-now|callsling\.(com|net)|callsling-relay|callsling_(sync|recording)_ticket|claim_callsling_|recording_url|load-callsling-history|callCallSling|runSync\s*\(|setInterval\s*\(|refetchInterval\s*:/i;
  for (const file of globSync("src/**/*.{ts,tsx,js,jsx,mjs}")) {
    if (/(\.test\.|\.spec\.|database\.types\.ts$)/.test(file)) continue;
    const code = readFileSync(file, "utf8").replace(/\.from\(["']callsling-recordings["']\)/g, "");
    const checked =
      file.replaceAll("\\", "/") === "src/server/services/storage.ts"
        ? code.replace('"/storage/v1/object/authenticated/callsling-recordings/"', '""')
        : code;
    assert.doesNotMatch(checked, provider, file);
  }
});

test("leaves scheduling and sync state to the existing jobs", () => {
  for (const file of globSync("supabase/migrations/*.sql")) {
    const sql = readFileSync(file, "utf8").replace(/--.*$/gm, "");
    assert.doesNotMatch(
      sql,
      /cron\s*\.|net\s*\.\s*http_|\bcallsling_sync\b|issue_callsling_|claim_callsling_|\bpg_cron\b/i,
      file,
    );
  }
});
