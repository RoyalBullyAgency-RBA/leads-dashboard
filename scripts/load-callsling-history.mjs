// Loads the CallSling history copy (#65) into the app (#68): every page of calls, texts, tracking
// numbers, companies and campaigns in the copy's manifest, checked against its sha256, posted a few
// at a time to the callsling-history-load edge function. Run it once, by hand:
//
//   node scripts/load-callsling-history.mjs [copy folder]
//
// The folder defaults to the copy brought home in #65. It asks for the app's sign-in (the password
// at a hidden prompt) and keeps neither. Loading again stores nothing: each row is kept only when it
// says something new (supabase/migrations/*_callsling_api_rows.sql).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";
import { MAX_PAGES, isEndpoint } from "../supabase/functions/_shared/callsling-rows.ts";

const folder = process.argv[2] ?? ".scratch/leads-dashboard/callsling-history-2026-10-21/server";

// Pages, in the manifest's order, each checked against it before anything is sent.
const pages = [];
const problems = [];
for (const line of readFileSync(join(folder, "manifest.jsonl"), "utf8").split(/\r?\n/)) {
  if (!line.trim()) continue;
  const entry = JSON.parse(line);
  if (!isEndpoint(entry.endpoint)) continue;
  if (entry.http !== 200) {
    problems.push(`${entry.file}: CallSling answered HTTP ${entry.http}`);
    continue;
  }
  const bytes = readFileSync(join(folder, entry.file));
  if (createHash("sha256").update(bytes).digest("hex") !== entry.sha256) {
    problems.push(`${entry.file}: its sha256 doesn't match the manifest`);
    continue;
  }
  pages.push({ endpoint: entry.endpoint, read_at: entry.fetched_at, body: bytes.toString("utf8") });
}
if (problems.length) {
  console.error(
    `Nothing was loaded. The copy has ${problems.length} problem(s):\n- ${problems.join("\n- ")}`,
  );
  process.exit(1);
}
console.log(`${pages.length} pages to load from ${folder}.`);

const env = { ...readEnv(".env"), ...readEnv(".env.local") };
const url = env["VITE_SUPABASE_URL"];
const key = env["VITE_SUPABASE_PUBLISHABLE_KEY"];
if (!url || !key) {
  console.error(
    "load-callsling-history: .env needs VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY",
  );
  process.exit(2);
}
const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const email = await ask("The app's sign-in email: ");
const password = await ask("Password (hidden): ", { hidden: true });
const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
if (signInError) {
  console.error(`Couldn't sign in: ${signInError.message}`);
  process.exit(1);
}

const totals = new Map();
for (let i = 0; i < pages.length; i += MAX_PAGES) {
  const batch = pages.slice(i, i + MAX_PAGES);
  const { data, error } = await supabase.functions.invoke("callsling-history-load", {
    body: { pages: batch },
  });
  if (error) {
    const body = await error.context?.json?.().catch(() => null);
    console.error(
      `Pages ${i + 1}-${i + batch.length} weren't loaded: ${body?.error ?? error.message}. ` +
        "Running it again is safe: what was stored stays, and stores nothing twice.",
    );
    report();
    process.exit(1);
  }
  for (const page of data.pages) {
    const total = totals.get(page.endpoint) ?? { pages: 0, rows: 0, stored: 0 };
    total.pages++;
    total.rows += page.rows;
    total.stored += page.stored;
    totals.set(page.endpoint, total);
  }
  console.log(`Loaded pages ${i + 1}-${i + batch.length} of ${pages.length}.`);
}
report();
await supabase.auth.signOut();

function report() {
  console.log("\nendpoint           pages   rows  stored now");
  for (const [endpoint, t] of totals) {
    console.log(
      `${endpoint.padEnd(18)} ${String(t.pages).padStart(5)} ${String(t.rows).padStart(6)} ${String(t.stored).padStart(11)}`,
    );
  }
}

function readEnv(file) {
  try {
    return Object.fromEntries(
      readFileSync(file, "utf8")
        .split(/\r?\n/)
        .map((line) => line.match(/^\s*([A-Z_]+)\s*=\s*"?([^"]*)"?\s*$/))
        .filter(Boolean)
        .map((m) => [m[1], m[2]]),
    );
  } catch {
    return {};
  }
}

// A prompt whose answer isn't echoed when `hidden`.
function ask(question, { hidden = false } = {}) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) {
    rl._writeToOutput = (text) => {
      if (text.includes(question)) rl.output.write(text);
    };
  }
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer.trim());
    }),
  );
}
