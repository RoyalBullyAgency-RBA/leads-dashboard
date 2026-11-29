// A missing table answers PGRST205; a permission error proves the table exists.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { parse } from "../supabase/functions/_shared/callsling-api.ts";
import { readEnv } from "./by-hand.ts";

// What PostgREST answers about a table it refuses or doesn't have.
const refusal = z.object({ code: z.unknown(), message: z.unknown() });

const env = readEnv(".env");
const url = (env["VITE_SUPABASE_URL"] ?? "").replace(/\/+$/u, "");
const key = env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "";
if (url === "" || key === "") {
  console.error(
    "check-live-schema: .env needs VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY",
  );
  process.exit(2);
}

const dir = "supabase/migrations";
// A file's creates count before its drops.
const changes = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .flatMap((file) => {
    const sql = readFileSync(join(dir, file), "utf8");
    const creates = [...sql.matchAll(/create table (?:if not exists )?public\.(\w+)/giu)];
    const drops = [...sql.matchAll(/drop table (?:if exists )?public\.(\w+)/giu)];
    return [
      ...creates.flatMap(([, name]) => (name === undefined ? [] : [{ name, dropped: false }])),
      ...drops.flatMap(([, name]) => (name === undefined ? [] : [{ name, dropped: true }])),
    ];
  });
const droppedLast = new Map(changes.map((change) => [change.name, change.dropped]));
const created = new Set(changes.filter((change) => !change.dropped).map((change) => change.name));
const tables = [...created].filter((t) => droppedLast.get(t) === false);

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
  // Not JSON proves nothing.
  const body = parse(text);
  const refused = refusal.safeParse(body);
  const { code, message } = refused.success ? refused.data : {};
  if (code === "PGRST205") missing.push(table);
  else if (status === 200 && Array.isArray(body)) continue;
  else if (code === "42501" && message === `permission denied for table ${table}`) continue;
  else {
    const said = text.slice(0, 200).replace(/\s+/gu, " ");
    unproven.push(`${table}: HTTP ${String(status)} ${said}`);
  }
}

if (missing.length > 0)
  console.error(
    `check-live-schema: not on the live database yet: ${missing.join(", ")}.\n` +
      "Apply the pending migrations in Lovable (docs/agents/lovable-cloud.md).",
  );
if (unproven.length > 0)
  console.error(
    `check-live-schema: these answers don't show whether the table is live:\n- ${unproven.join("\n- ")}`,
  );
// exitCode, not exit(): exiting with fetch's sockets still open crashes Node on Windows.
if (missing.length > 0 || unproven.length > 0) process.exitCode = 1;
else
  console.log(
    `check-live-schema: all ${String(tables.length)} tables are live (${tables.join(", ")}).`,
  );
