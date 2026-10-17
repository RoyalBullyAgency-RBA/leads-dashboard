// PROTOTYPE sample data. Made up: no real callers, numbers or recordings.
// Shaped like CallSling's Call Reports columns (Company, Campaign, Date & Time, Caller,
// Tracking Number, Location, Status, Duration, Recording) and text leads (from, message, date).
// Only "WB Roofing" for Flying Cow Roofing is a known campaign name (#6); the rest are invented.

export type MessageKind = "call" | "text";
export type CallStatus = "completed" | "no-answer" | "busy";
export type Flag = "suspected-junk" | "blocked" | null;

export interface SampleMessage {
  id: string;
  kind: MessageKind;
  campaign: string;
  company: string;
  callerName: string | null;
  callerPhone: string;
  location: string;
  trackingNumber: string;
  at: number; // ms since epoch, UTC
  status: CallStatus | null; // calls only
  durationSec: number | null; // calls only
  hasRecording: boolean;
  text: string | null; // texts only
  flag: Flag;
}

export interface Campaign {
  name: string;
  company: string;
  trackingNumber: string;
  asks: string[];
}

export const CAMPAIGNS: Campaign[] = [
  {
    name: "WB Roofing",
    company: "Flying Cow Roofing",
    trackingNumber: "(469) 555-0141",
    asks: [
      "Hi, do you do roof inspections after hail? Our neighbor had damage.",
      "Need a quote to replace shingles on a two-story house.",
    ],
  },
  {
    name: "Art Electric Search",
    company: "Art Electric",
    trackingNumber: "(214) 555-0122",
    asks: [
      "Can someone come look at a breaker that keeps tripping?",
      "Looking to add an EV charger in the garage. Do you do that?",
    ],
  },
  {
    name: "Drainiacs Plumbing",
    company: "Drainiacs",
    trackingNumber: "(972) 555-0108",
    asks: [
      "Kitchen sink backing up again, are you available tomorrow morning?",
      "Water heater is leaking, how soon can someone come?",
    ],
  },
  {
    name: "Home Base Remodel",
    company: "Home Base",
    trackingNumber: "(817) 555-0175",
    asks: [
      "Looking for a quote on a bathroom remodel. When could you come by?",
      "Do you do kitchen cabinets and countertops?",
    ],
  },
  {
    name: "Nu Sunn Solar",
    company: "Nu Sunn",
    trackingNumber: "(502) 555-0190",
    asks: [
      "Is this still the number for solar panel estimates?",
      "What would solar cost for a 2,400 sq ft home?",
    ],
  },
  {
    name: "Trake Roofing",
    company: "Trake Construction",
    trackingNumber: "(940) 555-0163",
    asks: [
      "Got a missed call from this number?",
      "Storm took part of our roof off last night, can you help?",
    ],
  },
];

const NAMES = [
  "Maria Lopez",
  "James Carter",
  null,
  "Priya Shah",
  "Derek Olsen",
  null,
  "Angela Brooks",
  "Tom Nguyen",
  "Kelly Ramirez",
  null,
  "Marcus Hill",
  "Sandra Price",
  "Luis Ortega",
  null,
  "Hannah Cole",
  "Victor Reyes",
  "Beth Turner",
  "Omar Haddad",
];
const CITIES = [
  "Dallas, TX",
  "Plano, TX",
  "Frisco, TX",
  "Denton, TX",
  "Fort Worth, TX",
  "Irving, TX",
  "McKinney, TX",
  "Garland, TX",
  "Louisville, KY",
  "Arlington, TX",
];
const JUNK_TEXT = "We are offering SEO services for contractors, reply YES for a free audit";

// Seeded so server and browser render the same list.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function pick<T>(list: T[], x: number): T {
  return list[Math.floor(x * list.length) % list.length]!;
}

// 2026-10-17 18:00 Central (23:00 UTC)
export const NOW = Date.UTC(2026, 9, 17, 23, 0);
const CENTRAL_MIDNIGHT = Date.UTC(2026, 9, 17, 5, 0);

function build(): SampleMessage[] {
  const r = rng(17);
  const out: SampleMessage[] = [];
  for (let i = 0; i < 46; i++) {
    const c = pick(CAMPAIGNS, r());
    const kind: MessageKind = r() < 0.22 ? "text" : "call";
    const roll = r();
    const status: CallStatus | null =
      kind === "text" ? null : roll < 0.68 ? "completed" : roll < 0.9 ? "no-answer" : "busy";
    const flagRoll = r();
    const flag: Flag = flagRoll < 0.08 ? "blocked" : flagRoll < 0.2 ? "suspected-junk" : null;
    // Business hours, Central: today up to 5 PM, earlier days 7 AM to 8 PM.
    const day = Math.floor(r() * 4);
    const minute = (7 * 60 + Math.floor(r() * (day === 0 ? 10 : 13) * 60)) * 60_000;
    const at = CENTRAL_MIDNIGHT - day * 86_400_000 + minute;
    out.push({
      id: `m${i + 1}`,
      kind,
      campaign: c.name,
      company: c.company,
      callerName: flag ? null : pick(NAMES, r()),
      callerPhone: `(${pick(["214", "469", "972", "817", "940"], (i % 5) / 5)}) 555-${String(100 + ((i * 37) % 99)).padStart(4, "0")}`,
      location: pick(CITIES, r()),
      trackingNumber: c.trackingNumber,
      at,
      status,
      durationSec:
        status === "completed"
          ? flag
            ? 4 + Math.floor(r() * 20)
            : 35 + Math.floor(r() * 600)
          : status
            ? 0
            : null,
      hasRecording: status === "completed",
      text: kind === "text" ? (flag === "suspected-junk" ? JUNK_TEXT : pick(c.asks, r())) : null,
      flag,
    });
  }
  return out.sort((a, b) => b.at - a.at);
}

export const MESSAGES = build();

export function byCampaign(list: SampleMessage[]) {
  return CAMPAIGNS.map((c) => ({
    ...c,
    messages: list.filter((m) => m.campaign === c.name),
  })).filter((g) => g.messages.length > 0);
}

// Formatting in Central time by fixed offset (CDT, UTC-5) so SSR and browser agree.
const pad = (n: number) => String(n).padStart(2, "0");
function central(ms: number) {
  return new Date(ms - 5 * 3600_000);
}
export function fmtTime(ms: number) {
  const d = central(ms);
  const h = d.getUTCHours();
  return `${((h + 11) % 12) + 1}:${pad(d.getUTCMinutes())} ${h < 12 ? "AM" : "PM"}`;
}
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function fmtDay(ms: number) {
  const d = central(ms);
  const today = central(NOW);
  const diff = Math.round(
    (Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()) -
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())) /
      86_400_000,
  );
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}
export function fmtWhen(ms: number) {
  return `${fmtDay(ms)}, ${fmtTime(ms)}`;
}
export function fmtDuration(sec: number | null) {
  if (sec == null) return "";
  if (sec === 0) return "0:00";
  return `${Math.floor(sec / 60)}:${pad(sec % 60)}`;
}
export function statusLabel(m: SampleMessage) {
  if (m.kind === "text") return "Text";
  return m.status === "completed" ? "Answered" : m.status === "no-answer" ? "No answer" : "Busy";
}
export function flagLabel(f: Flag) {
  return f === "blocked" ? "Blocked caller" : f === "suspected-junk" ? "Suspected junk" : null;
}
export function initials(name: string | null) {
  if (!name) return "?";
  return name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2);
}
