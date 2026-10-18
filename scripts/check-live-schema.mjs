// Checks that every table the migrations create exists on the live Lovable Cloud database. Reads
// each one through the public REST API with the publishable key from .env: a missing table answers
// PGRST205, while one the key isn't allowed to read answers an empty list or a permission error,
// which still proves it exists. Read-only. Run with `npm run check:live-schema` after a merge that
// adds a migration (docs/agents/lovable-cloud.md).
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
for (const table of tables) {
  const response = await fetch(`${url}/rest/v1/${table}?select=*&limit=0`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  const body = await response.json().catch(() => null);
  if (body?.code === "PGRST205") missing.push(table);
}

if (missing.length) {
  console.error(
    `check-live-schema: not on the live database yet: ${missing.join(", ")}.\n` +
      "Apply the pending migrations in Lovable (docs/agents/lovable-cloud.md).",
  );
  process.exit(1);
}
console.log(`check-live-schema: all ${tables.length} tables are live (${tables.join(", ")}).`);
