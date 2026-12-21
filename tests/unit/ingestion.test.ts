import { globSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Include server actions and their helpers. Stored activity and private bucket
// reads are allowed. Even Health's manual check can spend a provider request.
it("keeps provider work and polling out of dashboard actions", () => {
  const provider =
    /callsling-(sync|recordings|history-load|webhook)\b|health-check-now|callsling\.(com|net)|callsling-relay|callsling_(sync|recording)_ticket|claim_callsling_|recording_url|load-callsling-history|callCallSling|runSync\s*\(|setInterval\s*\(|refetchInterval\s*:/i;
  for (const file of globSync("src/**/*.{ts,tsx,js,jsx,mjs}")) {
    if (/(\.test\.|\.spec\.|database\.types\.ts$)/.test(file)) continue;
    const code = readFileSync(file, "utf8").replace(/\.from\(["']callsling-recordings["']\)/g, "");
    expect(code.match(provider)?.[0], file).toBeUndefined();
  }
});

it("leaves scheduling and sync state to the existing jobs", () => {
  for (const file of globSync("supabase/migrations/*.sql")) {
    const sql = readFileSync(file, "utf8").replace(/--.*$/gm, "");
    expect(
      sql.match(
        /cron\s*\.|net\s*\.\s*http_|\bcallsling_sync\b|issue_callsling_|claim_callsling_|\bpg_cron\b/i,
      )?.[0],
      file,
    ).toBeUndefined();
  }
});
