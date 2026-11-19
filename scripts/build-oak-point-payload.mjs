// Builds the rows that load Oak Point HVAC's 2025 calls into the app (#225), from the copy of
// reports.royalbully.com's `oakpoint_calls` in an ignored folder, and writes them back there:
//
//   node scripts/build-oak-point-payload.mjs [copy folder]
//
// It reads <folder>/oakpoint_calls.json and writes <folder>/oak-point-payload.json, an array of
// rows for store_new_callsling_calls (supabase/migrations/*_oak_point_calls.sql), oldest call
// first. Nothing is sent anywhere. It prints counts only: the calls hold callers' numbers. The load
// sends the array in chunks; store_new_callsling_calls skips any call the app already holds, so a
// chunk sent twice, or the whole load again, stores nothing.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { oakPointPayload } from "./oak-point-copy.ts";

const folder = process.argv[2] ?? ".scratch/leads-dashboard/oak-point-2025";
const copy = JSON.parse(readFileSync(join(folder, "oakpoint_calls.json"), "utf8"));
const result = oakPointPayload(copy);
if ("problems" in result) {
  console.error(
    `Nothing was written. The copy has ${result.problems.length} problem(s):\n- ${result.problems.join("\n- ")}`,
  );
  process.exit(1);
}

const out = join(folder, "oak-point-payload.json");
writeFileSync(out, JSON.stringify(result.rows), "utf8");
console.log(
  `${copy.rows.length} rows in the copy, ${result.rows.length} distinct calls, written to ${out}.`,
);
console.log(`Calls from ${result.first} to ${result.last} (CallSling's wall time).`);
for (const [number, calls] of Object.entries(result.byNumber).sort())
  console.log(`  tracking number ${number}: ${calls} calls`);
