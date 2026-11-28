// Run by hand: node scripts/load-callsling-history.mjs [copy folder]
import { createClient } from "@supabase/supabase-js";
import { MAX_PAGES } from "../supabase/functions/_shared/callsling-rows.ts";
import { ask, readEnv } from "./by-hand.ts";
import { LoadTally, readCopy, whyNotLoaded } from "./callsling-copy.ts";

const folder = process.argv[2] ?? ".scratch/leads-dashboard/callsling-history-2026-10-21/server";

const { pages, problems } = readCopy(folder);
if (problems.length > 0) {
  console.error(
    `Nothing was loaded. The copy has ${String(problems.length)} problem(s):\n- ${problems.join("\n- ")}`,
  );
  process.exit(1);
}
console.log(`${String(pages.length)} pages to load from ${folder}.`);

const env = { ...readEnv(".env"), ...readEnv(".env.local") };
const url = env["VITE_SUPABASE_URL"] ?? "";
const key = env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "";
if (url === "" || key === "") {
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

const tally = new LoadTally();
for (let i = 0; i < pages.length; i += MAX_PAGES) {
  const batch = pages.slice(i, i + MAX_PAGES);
  const which = `${String(i + 1)}-${String(i + batch.length)}`;
  const answer = await supabase.functions.invoke("callsling-history-load", {
    body: { pages: batch },
  });
  if (answer.error !== null) {
    console.error(
      `Pages ${which} weren't loaded: ${await whyNotLoaded(answer.error, answer.response)}. ` +
        "Running it again is safe: what was stored stays, and stores nothing twice.",
    );
    report();
    process.exit(1);
  }
  tally.add(answer.data);
  console.log(`Loaded pages ${which} of ${String(pages.length)}.`);
}
report();
await supabase.auth.signOut();

function report() {
  for (const line of tally.report()) console.log(line);
}
