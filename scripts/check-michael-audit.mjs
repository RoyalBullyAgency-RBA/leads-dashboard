// The answer key for matching Jobs to Leads (#227, spec #224 story 29): Michael's May 2025 lead to
// job audit for Oak Point, run through the Reconciliation module. Run it by hand from a checkout
// that holds his files (ignored; caller and customer data), not in CI:
//
//   node scripts/check-michael-audit.mjs [folder]
//
// The folder holds his workbooks as JSON (values as stored; header as row 0): may-audit.json, whose
// "HCP Jobs May 2025" sheet is the Jobs, and april-august.json, whose one sheet is CallSling's calls
// April to August; and Callsling-Oakpoint.csv, May's calls. His callers become Messages the Leads
// module reads, his Jobs become Jobs in the one shape. It prints counts and totals only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { formatDollars } from "../src/lib/jobs.ts";
import { everyLead } from "../src/lib/leads.ts";
import { phoneMatchDigits } from "../src/lib/phone-match.ts";
import { reconcile } from "../src/lib/reconciliation.ts";

const folder = process.argv[2] ?? ".scratch/leads-dashboard/michael-lead-to-job-audit";
const sheet = (file, name) => {
  const { sheets } = JSON.parse(readFileSync(join(folder, file), "utf8"));
  const found = name ? sheets.find((s) => s.name === name) : sheets[0];
  if (!found) throw new Error(`${file} has no sheet ${name}`);
  const [header, ...rows] = found.rows;
  return { header, rows };
};

// A tracking number as CallSling gives one, +1 and ten digits, so the 3773 filter below reads it.
// Callers stay as his files write them: one written two ways is two Lead objects, as the Leads
// module makes them, and reconcile counts them as one person.
const caller = (given) => String(given).trim();
const tracking = (given) => {
  const ten = phoneMatchDigits(String(given));
  return ten ? `+1${ten}` : String(given).trim();
};

let nextId = 1;
// A call as a Message, at a Central wall time (all of these are in daylight time, -05:00).
function call(callerGiven, wallTime, trackingGiven) {
  const key = `call:${nextId++}`;
  const at = new Date(`${wallTime}-05:00`);
  if (Number.isNaN(at.getTime())) throw new Error(`A call has an unreadable time`);
  return {
    key,
    channel: "call",
    direction: null,
    callerNumber: caller(callerGiven),
    trackingNumber: trackingGiven === null ? null : tracking(trackingGiven),
    trackingNumberId: null,
    at,
    status: null,
    durationSec: null,
    recordingUrl: null,
    body: null,
    company: null,
    campaign: null,
    shown: { recordId: key, feed: "history", at, fields: [] },
    others: [],
  };
}

// May's calls: CallSling's export, M/D/YYYY H:MM, numbers as xxx-xxx-xxxx, some with spaces after.
function mayCalls() {
  const [header, ...rows] = csv(readFileSync(join(folder, "Callsling-Oakpoint.csv"), "utf8"));
  const phone = header.indexOf("Phone Number");
  const when = header.indexOf("Date/Time");
  return rows.map((row) => {
    const [m, d, y, h, min] = row[when].trim().split(/[/ :]/).map(Number);
    const wall = `${y}-${pad(m)}-${pad(d)}T${pad(h)}:${pad(min)}:00`;
    return call(row[phone], wall, null);
  });
}

// April to August's calls: numbers stored as numbers with the leading 1, YYYY-MM-DD HH:MM:SS.
function aprilAugustCalls() {
  const { header, rows } = sheet("april-august.json");
  const phone = header.indexOf("Caller Phone Number");
  const tracking = header.indexOf("Tracking Phone Number");
  const when = header.indexOf("Call Date");
  return rows.map((row) => call(row[phone], row[when].replace(" ", "T"), row[tracking]));
}

// His Housecall Pro export: phones stored as numbers, amounts in dollars. It names no customer ID,
// so the customer's name stands in for it.
function jobs({ mainPhoneOnly }) {
  const { header, rows } = sheet("may-audit.json", "HCP Jobs May 2025");
  const col = (name) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`The Jobs sheet has no ${name} column`);
    return i;
  };
  const columns = [
    ["mobile", col("Phone number")],
    ["home", col("Customer home number")],
    ["work", col("Customer work number")],
  ];
  const [name, created, status, amount, due] = [
    "Customer name",
    "Job created date",
    "Current job status",
    "Job amount",
    "Due amount",
  ].map(col);
  return rows.map((row, i) => {
    const phones = (mainPhoneOnly ? columns.slice(0, 1) : columns)
      .filter(([, c]) => row[c] !== null && row[c] !== undefined && String(row[c]).trim())
      .map(([kind, c]) => ({
        kind,
        given: String(row[c]),
        tenDigits: phoneMatchDigits(String(row[c])),
      }));
    const createdAt = new Date(row[created]);
    return {
      jobsCrm: "Housecall Pro",
      crmJobId: `row ${i + 2}`,
      crmCustomerId: row[name] ?? null,
      customerName: row[name] ?? null,
      phones,
      email: null,
      address: null,
      createdAt,
      createdDay: String(row[created]).slice(0, 10),
      scheduledAt: null,
      status: row[status] ?? null,
      amountCents: dollarsToCents(row[amount]),
      owedCents: dollarsToCents(row[due]),
      readAt: new Date(),
      source: "file",
      sourceName: "Michael's May 2025 audit",
    };
  });
}

function run(label, calls, jobRows, expected) {
  // Every audit call is inbound, so no number needs telling apart as ours.
  const leads = everyLead({
    messages: calls,
    sourceOf: () => "CallSling",
    isOurs: () => false,
    now: new Date(),
  });
  const { overall, byStatus } = reconcile({ leads, jobs: jobRows }).totals;
  const result = `${overall.jobs} Jobs, ${formatDollars(overall.amountCents)}`;
  const ok = expected === undefined ? "" : result === expected ? "  ok" : `  EXPECTED ${expected}`;
  console.log(`${label}: ${result} (${leads.length} callers, ${calls.length} calls)${ok}`);
  for (const row of byStatus) {
    console.log(`    ${row.status}: ${row.jobs}, ${formatDollars(row.amountCents)}`);
  }
  return result === expected;
}

const may = mayCalls();
const aprilAugust = aprilAugustCalls();
const results = [
  run(
    "Michael's rule (main phone only), May CSV's calls",
    may,
    jobs({ mainPhoneOnly: true }),
    "26 Jobs, $58,699.53",
  ),
  run("Any phone, May CSV's calls", may, jobs({ mainPhoneOnly: false }), "31 Jobs, $59,273.53"),
  run(
    "Any phone, April-August file's calls",
    aprilAugust,
    jobs({ mainPhoneOnly: false }),
    "43 Jobs, $61,884.88",
  ),
];
// Calls on the number ending 3773 are CallSling's Equal Heat and Air campaign, not Oak Point's.
run(
  "Any phone, April-August file's calls, without the number ending 3773",
  aprilAugust.filter((m) => !m.trackingNumber?.endsWith("3773")),
  jobs({ mainPhoneOnly: false }),
  "43 Jobs, $61,884.88",
);
process.exit(results.every(Boolean) ? 0 : 1);

function dollarsToCents(value) {
  return typeof value === "number" ? Math.round(value * 100) : null;
}

function pad(n) {
  return String(n).padStart(2, "0");
}

// RFC 4180: quoted fields may hold commas, newlines and doubled quotes.
function csv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const body = text.replace(/^﻿/, "");
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quoted) {
      if (c === '"' && body[i + 1] === '"') ((field += '"'), i++);
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") (row.push(field), (field = ""));
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && body[i + 1] === "\n") i++;
      (row.push(field), rows.push(row), (row = []), (field = ""));
    } else field += c;
  }
  if (field || row.length) (row.push(field), rows.push(row));
  return rows.filter((r) => r.some((f) => f.trim()));
}
