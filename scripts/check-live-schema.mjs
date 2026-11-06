// Checks that every table the migrations create exists on the live Lovable Cloud database. Reads
// each one through the public REST API with the publishable key from .env: a missing table answers
// PGRST205, while one the key isn't allowed to read answers a list or the permission error for that
// table, which proves it exists. Any other answer, such as an invalid key or a gateway's HTML page,
// proves nothing, so the check fails and shows it (#146). Read-only. Run with
// `npm run check:live-schema` after a merge that adds a migration (docs/agents/lovable-cloud.md).
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const env = Object.fromEntries(
  readFileSync(".env", "utf8")
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*([A-Z_]+)\s*=\s*"?([^"]*)"?\s*$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
const url = env["VITE_SUPABASE_URL"]?.replace(/\/+$/, "");
const key = env["VITE_SUPABASE_PUBLISHABLE_KEY"];
if (!url || !key) {
  console.error(
    "check-live-schema: .env needs VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY",
  );
  process.exit(2);
}

const dir = "supabase/migrations";
const created = new Set();
const dropped = new Set();
for (const file of readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  const sql = readFileSync(join(dir, file), "utf8");
  for (const [, name] of sql.matchAll(/create table (?:if not exists )?public\.(\w+)/gi)) {
    created.add(name);
    dropped.delete(name);
  }
  for (const [, name] of sql.matchAll(/drop table (?:if exists )?public\.(\w+)/gi))
    dropped.add(name);
}
const tables = [...created].filter((t) => !dropped.has(t));

const missing = [];
const unproven = [];
for (const table of tables) {
  let status, text;
  try {
    const response = await fetch(`${url}/rest/v1/${table}?select=*&limit=0`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    status = response.status;
    text = await response.text();
  } catch (error) {
    unproven.push(`${table}: no answer (${error.message})`);
    continue;
  }
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    // not JSON, so it proves nothing
  }
  if (body?.code === "PGRST205") missing.push(table);
  else if (status === 200 && Array.isArray(body)) continue;
  else if (body?.code === "42501" && body.message === `permission denied for table ${table}`)
    continue;
  else unproven.push(`${table}: HTTP ${status} ${text.slice(0, 200).replace(/\s+/g, " ")}`);
}

if (missing.length)
  console.error(
    `check-live-schema: not on the live database yet: ${missing.join(", ")}.\n` +
      "Apply the pending migrations in Lovable (docs/agents/lovable-cloud.md).",
  );
if (unproven.length)
  console.error(
    `check-live-schema: these answers don't show whether the table is live:\n- ${unproven.join("\n- ")}`,
  );
// exitCode, not exit(): exiting with fetch's sockets still open crashes Node on Windows.
if (missing.length || unproven.length) process.exitCode = 1;
else console.log(`check-live-schema: all ${tables.length} tables are live (${tables.join(", ")}).`);
