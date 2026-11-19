// Builds the payload that loads Michael's transcripts into the app (#233), once, by hand:
//
//   node scripts/build-michael-transcripts.mjs [sheet.xlsx] [oakpoint_calls.json]
//
// Reads `Callsling Jobs August 2025.xlsx` and the Oak Point calls copy (#225), both in ignored
// folders, joins each transcript to its call (src/lib/michael-transcripts.ts says how), and writes
// two files beside the sheet: `transcripts-payload.json`, the array store_call_transcripts takes
// (supabase/migrations/*_call_transcripts.sql), and `transcripts-unjoined.json`, the rows that
// joined to no call. It prints counts only: the files hold caller data and stay where they are.
// Sending the payload is a separate step, in chunks, by whoever runs the load; loading it again
// stores 0.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { michaelTranscripts } from "../src/lib/michael-transcripts.ts";
import { readXlsx } from "./xlsx.mjs";

const sheetPath =
  process.argv[2] ??
  ".scratch/leads-dashboard/michael-lead-to-job-audit/Callsling Jobs August 2025.xlsx";
const callsPath = process.argv[3] ?? ".scratch/leads-dashboard/oak-point-2025/oakpoint_calls.json";

const sheets = readXlsx(sheetPath);
if (sheets.size !== 1) throw new Error(`Expected one sheet, found ${sheets.size}.`);
const [sheet] = sheets.values();
const calls = JSON.parse(readFileSync(callsPath, "utf8")).rows;
if (!Array.isArray(calls)) throw new Error(`${callsPath} has no rows array.`);

const { payload, unjoined, counts } = michaelTranscripts(sheet, calls);
const out = dirname(sheetPath);
writeFileSync(join(out, "transcripts-payload.json"), JSON.stringify(payload, null, 1));
writeFileSync(join(out, "transcripts-unjoined.json"), JSON.stringify(unjoined, null, 1));

const reasons = new Map();
for (const u of unjoined) reasons.set(u.reason, (reasons.get(u.reason) ?? 0) + 1);
console.log(`Sheet rows:                 ${counts.rows}`);
console.log(`With a transcript:          ${counts.transcripts}`);
console.log(`Joined by call ID:          ${counts.joinedById}`);
console.log(`Joined by number and time:  ${counts.joinedByNumberAndTime}`);
console.log(`Unjoined (not stored):      ${counts.unjoined}`);
for (const [reason, n] of reasons) console.log(`  ${n} ${reason}`);
console.log(
  `Payload rows:               ${payload.length}  -> ${join(out, "transcripts-payload.json")}`,
);
