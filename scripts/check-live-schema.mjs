// A missing table answers PGRST205; a permission error proves the table exists.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const env = Object.fromEntries(
  readFileSync(".env", "utf8")
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*([A-Z_]+)\s*=\s*"?([^"]*)"?\s*$/))
    .filter((m) => m !== null)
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
    unproven.push(
      `${table}: no answer (${error instanceof Error ? error.message : String(error)})`,
    );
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
