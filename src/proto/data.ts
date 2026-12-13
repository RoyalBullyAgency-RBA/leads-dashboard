// Prototype data: all made up, generated from a fixed seed so every load (and SSR) is identical.
// Day 0 is the fake "today", 2026-12-13 in America/Chicago. Negative days are in the past.

export const TODAY = { y: 2026, m: 11, d: 13 };
export const HISTORY_DAYS = 200;

export type SourceId =
  | "google-ads"
  | "gbp"
  | "lsa"
  | "website"
  | "facebook"
  | "door-hangers"
  | "unlabelled";

export const SOURCES: { id: SourceId; label: string }[] = [
  { id: "google-ads", label: "Google Ads" },
  { id: "gbp", label: "Google Business Profile" },
  { id: "lsa", label: "Local Services Ads" },
  { id: "website", label: "Website" },
  { id: "facebook", label: "Facebook Ads" },
  { id: "door-hangers", label: "Door hangers" },
  { id: "unlabelled", label: "Unlabelled" },
];

export const sourceLabel = (id: string) => SOURCES.find((s) => s.id === id)?.label ?? id;

export type Ev = {
  day: number;
  minute: number; // minutes after midnight, Chicago time
  kind: "call" | "text";
  dir: "in" | "out";
  answered?: boolean;
  seconds?: number;
  body?: string;
};

export type Person = {
  id: string;
  owner: string; // client id, or "co:<company id>" when the company is unlinked
  phone: string;
  name: string | null;
  city: string;
  source: SourceId;
  events: Ev[];
};

export type Client = {
  id: string;
  name: string;
  trade: string;
  company: string | null; // linked CallSling company name
};

export type Company = { id: string; name: string; suggested?: string };

type Profile = {
  rate: (day: number) => number; // people per day
  answer: (day: number) => number;
  callback: (day: number) => number;
  follow: (day: number) => number;
  sources: Partial<Record<SourceId, number>>;
};

const flat = (v: number) => () => v;
const recent = (before: number, after: number, from: number) => (d: number) =>
  d >= from ? after : before;

export const CLIENTS: Client[] = [
  { id: "lone-star-plumbing", name: "Lone Star Plumbing", trade: "Plumbing", company: "Lone Star Plumbing LLC" },
  { id: "bluebonnet-hvac", name: "Bluebonnet HVAC", trade: "Heating and cooling", company: "Bluebonnet Air" },
  { id: "prairie-roofing", name: "Prairie Roofing", trade: "Roofing", company: "Prairie Roofing & Gutters" },
  { id: "cedar-park-electric", name: "Cedar Park Electric", trade: "Electrical", company: "Cedar Park Electric Co" },
  { id: "hill-country-pest", name: "Hill Country Pest Control", trade: "Pest control", company: "Hill Country Pest" },
  { id: "gulf-coast-garage", name: "Gulf Coast Garage Doors", trade: "Garage doors", company: "Gulf Coast Doors" },
  { id: "brazos-pools", name: "Brazos Pool Service", trade: "Pools", company: "Brazos Pools" },
  { id: "red-river-landscaping", name: "Red River Landscaping", trade: "Landscaping", company: "Red River Lawn" },
  { id: "trinity-water-heaters", name: "Trinity Water Heaters", trade: "Water heaters", company: "Trinity WH" },
  { id: "alamo-foundation", name: "Alamo Foundation Repair", trade: "Foundation repair", company: "Alamo Foundation" },
  { id: "pecan-street-painting", name: "Pecan Street Painting", trade: "Painting", company: "Pecan St Painting" },
  { id: "big-sky-solar", name: "Big Sky Solar", trade: "Solar", company: null },
  { id: "mesquite-tree-care", name: "Mesquite Tree Care", trade: "Tree care", company: null },
];

export const UNLINKED: Company[] = [
  { id: "c-bss", name: "BigSky Solar Installs", suggested: "big-sky-solar" },
  { id: "c-mtc", name: "Mesquite Tree & Stump" , suggested: "mesquite-tree-care" },
  { id: "c-sun", name: "Sunbelt Plumbing (old number)" },
  { id: "c-test", name: "Test company - CallSling demo" },
];

const PROFILES: Record<string, Profile | undefined> = {
  "lone-star-plumbing": {
    rate: flat(0.95), answer: flat(0.78), callback: flat(0.98), follow: flat(0.04),
    sources: { "google-ads": 5, lsa: 4, gbp: 3, website: 2, unlabelled: 1 },
  },
  "bluebonnet-hvac": {
    rate: flat(0.8), answer: recent(0.7, 0.35, -16), callback: recent(0.95, 0.3, -16), follow: flat(0.08),
    sources: { "google-ads": 5, lsa: 3, gbp: 2, facebook: 1 },
  },
  "prairie-roofing": {
    rate: flat(0.5), answer: flat(0.6), callback: flat(0.97), follow: recent(0.06, 0.55, -25),
    sources: { gbp: 4, "google-ads": 2, "door-hangers": 2, website: 1 },
  },
  "cedar-park-electric": {
    rate: recent(0.65, 0.22, -30), answer: flat(0.8), callback: flat(0.98), follow: flat(0.05),
    sources: { "google-ads": 4, gbp: 3, website: 1 },
  },
  "hill-country-pest": {
    rate: flat(0.55), answer: flat(0.85), callback: flat(1), follow: flat(0.03),
    sources: { gbp: 4, lsa: 3, "door-hangers": 2 },
  },
  "gulf-coast-garage": {
    rate: flat(0.45), answer: flat(0.6), callback: recent(0.95, 0.6, -30), follow: flat(0.12),
    sources: { "google-ads": 3, lsa: 3, unlabelled: 1 },
  },
  "brazos-pools": {
    rate: flat(0.4), answer: flat(0.82), callback: flat(1), follow: flat(0.04),
    sources: { gbp: 3, facebook: 2, website: 1 },
  },
  "red-river-landscaping": {
    rate: recent(0.3, 0, -33), answer: flat(0.9), callback: flat(1), follow: flat(0.03),
    sources: { gbp: 3, "door-hangers": 3, facebook: 1 },
  },
  "trinity-water-heaters": {
    rate: flat(0.4), answer: flat(0.75), callback: flat(0.98), follow: recent(0.05, 0.5, -30),
    sources: { "google-ads": 3, lsa: 2, unlabelled: 2 },
  },
  "alamo-foundation": {
    rate: flat(0.35), answer: flat(0.8), callback: flat(1), follow: flat(0.04),
    sources: { "google-ads": 3, website: 2, gbp: 2 },
  },
  // Linked, but no calls or texts have ever come through.
  "pecan-street-painting": undefined,
  "big-sky-solar": undefined,
  "mesquite-tree-care": undefined,
};

const COMPANY_PROFILES: Record<string, Profile> = {
  "c-bss": { rate: recent(0, 0.25, -60), answer: flat(0.6), callback: flat(0.7), follow: flat(0.1), sources: { unlabelled: 1 } },
  "c-mtc": { rate: recent(0, 0.12, -40), answer: flat(0.7), callback: flat(0.8), follow: flat(0.1), sources: { unlabelled: 1 } },
  "c-sun": { rate: recent(0.05, 0.02, -60), answer: flat(0.4), callback: flat(0.5), follow: flat(0.1), sources: { unlabelled: 1 } },
  "c-test": { rate: (d) => (d > -100 && d < -90 ? 0.6 : 0), answer: flat(1), callback: flat(1), follow: flat(0), sources: { unlabelled: 1 } },
};

// --- seeded random ---
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ["Maria", "James", "Linda", "Robert", "Ana", "Michael", "Jessica", "David", "Carmen", "Chris", "Patricia", "Daniel", "Sarah", "Jose", "Karen", "Tyler", "Brenda", "Luis", "Amanda", "Kevin"];
const LAST = ["Gonzalez", "Smith", "Nguyen", "Johnson", "Martinez", "Brown", "Garcia", "Davis", "Lopez", "Wilson", "Hernandez", "Miller", "Patel", "Moore", "Rivera"];
const CITIES = ["Austin", "Round Rock", "Pflugerville", "Georgetown", "Leander", "San Marcos", "Kyle", "Cedar Park", "Buda", "Manor"];
const AREA = ["512", "737", "210", "254", "830"];

const IN_FIRST = [
  "Hi, do you have anyone available this week?",
  "Hello, looking for a quote. Can someone call me?",
  "Saw your ad. How soon could you come out?",
  "Is this the right number to book an appointment?",
  "Hi there, what are your rates?",
  "Can you text me back? Can't talk at work.",
];
const IN_LATER = [
  "Any update on this?",
  "Just checking back, still need someone to come out.",
  "Hello? Still interested.",
  "What time works tomorrow?",
  "Can you send the estimate by text?",
  "Tried calling back, no answer.",
];
const OUT = [
  "Hi, thanks for reaching out! When's a good time to call?",
  "Sorry we missed you. We can come out tomorrow morning, does 9am work?",
  "Thanks! We have an opening Thursday afternoon.",
  "Got it, sending the estimate over now.",
];
const IN_REPLY = ["Thursday works, thanks!", "Perfect, see you then.", "Great, thank you.", "OK sounds good."];

function pickWeighted<T extends string>(rnd: () => number, w: Partial<Record<T, number>>): T {
  const entries = Object.entries(w) as [T, number][];
  const total = entries.reduce((s, [, v]) => s + v, 0);
  let r = rnd() * total;
  for (const [k, v] of entries) {
    r -= v;
    if (r <= 0) return k;
  }
  return entries[0]![0];
}

function poisson(rnd: () => number, lambda: number) {
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= rnd();
  } while (p > L);
  return k - 1;
}

const NOW_MINUTE = 14 * 60 + 20; // fake now is 2:20pm on day 0

function generate(owner: string, profile: Profile, seed: number): Person[] {
  const rnd = mulberry32(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)]!;
  const people: Person[] = [];
  for (let day = -HISTORY_DAYS; day <= 0; day++) {
    const n = poisson(rnd, profile.rate(day));
    for (let i = 0; i < n; i++) {
      const events: Ev[] = [];
      let minute = 7 * 60 + Math.floor(rnd() * 13 * 60);
      if (day === 0 && minute > NOW_MINUTE) minute = Math.floor(rnd() * NOW_MINUTE);
      const byText = rnd() < 0.25;
      let contacted = false;
      if (byText) {
        events.push({ day, minute, kind: "text", dir: "in", body: pick(IN_FIRST) });
      } else {
        const answered = rnd() < profile.answer(day);
        events.push({ day, minute, kind: "call", dir: "in", answered, seconds: answered ? 45 + Math.floor(rnd() * 420) : 0 });
        contacted = answered;
      }
      let at = { day, minute };
      const later = (maxDays: number) => {
        let d = at.day + Math.floor(rnd() * (maxDays + 1));
        let m = d === at.day ? at.minute + 10 + Math.floor(rnd() * 180) : 8 * 60 + Math.floor(rnd() * 10 * 60);
        if (m > 20 * 60) { d += 1; m = 8 * 60 + Math.floor(rnd() * 120); }
        return { day: d, minute: m };
      };
      const fits = (t: { day: number; minute: number }) => t.day < 0 || (t.day === 0 && t.minute <= NOW_MINUTE);
      if (!contacted && rnd() < profile.callback(day)) {
        const t = later(1);
        if (fits(t)) {
          if (rnd() < 0.55) {
            const answered = rnd() < 0.7;
            events.push({ ...t, kind: "call", dir: "out", answered, seconds: answered ? 60 + Math.floor(rnd() * 300) : 0 });
          } else {
            events.push({ ...t, kind: "text", dir: "out", body: pick(OUT) });
          }
          at = t;
          contacted = true;
        }
      }
      if (contacted) {
        if (rnd() < profile.follow(at.day)) {
          const t = later(3);
          if (fits(t)) {
            if (rnd() < 0.7) events.push({ ...t, kind: "text", dir: "in", body: pick(IN_LATER) });
            else events.push({ ...t, kind: "call", dir: "in", answered: false, seconds: 0 });
          }
        } else if (rnd() < 0.4) {
          const t = later(1);
          if (fits(t)) {
            events.push({ ...t, kind: "text", dir: "in", body: pick(IN_REPLY) });
            const t2 = { day: t.day, minute: t.minute + 5 + Math.floor(rnd() * 40) };
            if (fits(t2)) events.push({ ...t2, kind: "text", dir: "out", body: "Great, you're booked. See you then!" });
          }
        }
      }
      // A few come back weeks later and get through.
      if (rnd() < 0.07) {
        const back = day + 20 + Math.floor(rnd() * 40);
        if (back < 0) events.push({ day: back, minute: 9 * 60 + Math.floor(rnd() * 8 * 60), kind: "call", dir: "in", answered: true, seconds: 120 + Math.floor(rnd() * 200) });
      }
      events.sort((a, b) => a.day - b.day || a.minute - b.minute);
      const named = rnd() < 0.55;
      people.push({
        id: `${owner.replace("co:", "")}-${people.length + 1}`,
        owner,
        phone: `(${pick(AREA)}) 555-${String(1000 + Math.floor(rnd() * 9000))}`,
        name: named ? `${pick(FIRST)} ${pick(LAST)}` : null,
        city: pick(CITIES),
        source: pickWeighted(rnd, profile.sources),
        events,
      });
    }
  }
  return people;
}

let seed = 7;
export const PEOPLE: Person[] = [
  ...CLIENTS.flatMap((c) => {
    seed += 101;
    const p = PROFILES[c.id];
    const made = p ? generate(c.id, p, seed) : [];
    // Red River Landscaping is in its winter lull: nothing at all lately.
    if (c.id === "red-river-landscaping") return made.filter((x) => x.events.every((e) => e.day < -34));
    return made;
  }),
  ...UNLINKED.flatMap((c) => {
    seed += 101;
    return generate(`co:${c.id}`, COMPANY_PROFILES[c.id]!, seed);
  }),
];

// Pecan Street Painting was linked 3 weeks ago; Mesquite and Big Sky have no link.
export const LINKED_SINCE: Record<string, string> = {
  "pecan-street-painting": "Nov 22",
};
