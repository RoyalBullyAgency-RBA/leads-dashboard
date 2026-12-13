import { CLIENTS, LINKED_SINCE, PEOPLE, TODAY, type Client, type Ev, type Person } from "./data";

export type State = "never" | "follow" | "reached";
export const STATE_LABEL: Record<State, string> = {
  never: "Never reached",
  follow: "Needs follow-up",
  reached: "Reached",
};

export type Range = { start: number; end: number };
export type Window = { cur: Range; prev: Range; days: number };

// ---- dates ----
export function dateOf(day: number) {
  return new Date(Date.UTC(TODAY.y, TODAY.m, TODAY.d + day));
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function dayLabel(day: number) {
  const d = dateOf(day);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}
export function isoOf(day: number) {
  return dateOf(day).toISOString().slice(0, 10);
}
export function dayOfIso(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const t = Date.UTC(y!, m! - 1, d!);
  return Math.round((t - dateOf(0).getTime()) / 86400000);
}
export function timeLabel(minute: number) {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}
export function whenLabel(ev: { day: number; minute: number }) {
  if (ev.day === 0) return `Today ${timeLabel(ev.minute)}`;
  if (ev.day === -1) return `Yesterday ${timeLabel(ev.minute)}`;
  return `${dayLabel(ev.day)}, ${timeLabel(ev.minute)}`;
}
export function agoLabel(day: number) {
  if (day === 0) return "today";
  if (day === -1) return "yesterday";
  return `${-day} days ago`;
}

export function windowOf(period: string, from?: string, to?: string): Window {
  if (period === "custom" && from && to) {
    const a = Math.max(-180, Math.min(0, dayOfIso(from)));
    const b = Math.max(a, Math.min(0, dayOfIso(to)));
    const days = b - a + 1;
    return { cur: { start: a, end: b }, prev: { start: a - days, end: a - 1 }, days };
  }
  const days = period === "7" ? 7 : period === "90" ? 90 : 30;
  return { cur: { start: -(days - 1), end: 0 }, prev: { start: -(2 * days - 1), end: -days }, days };
}

export function periodLabel(period: string, w: Window) {
  if (period === "custom") return `${dayLabel(w.cur.start)} – ${dayLabel(w.cur.end)}`;
  return `Last ${w.days} days`;
}

// ---- people ----
const inRange = (e: Ev, r: Range) => e.day >= r.start && e.day <= r.end;

export function stateOf(p: Person, end: number): State {
  const evs = p.events.filter((e) => e.day <= end);
  const twoWay = evs.some((e) => (e.kind === "call" && e.answered) || e.dir === "out");
  if (!twoWay) return "never";
  const last = evs[evs.length - 1]!;
  if (last.dir === "in" && !(last.kind === "call" && last.answered)) return "follow";
  return "reached";
}

export function peopleOf(owner: string | null, r: Range, source?: string) {
  return PEOPLE.filter(
    (p) =>
      (owner === null ? !p.owner.startsWith("co:") : p.owner === owner) &&
      (!source || p.source === source) &&
      p.events.some((e) => inRange(e, r)),
  );
}

export type Counts = { people: number; new: number; never: number; follow: number; reached: number; neverRecent: number };

export function countsOf(owner: string | null, r: Range, source?: string): Counts {
  const ps = peopleOf(owner, r, source);
  const c: Counts = { people: ps.length, new: 0, never: 0, follow: 0, reached: 0, neverRecent: 0 };
  for (const p of ps) {
    if (inRange(p.events[0]!, r)) c.new++;
    const s = stateOf(p, r.end);
    c[s]++;
    if (s === "never" && p.events[p.events.length - 1]!.day >= r.end - 6) c.neverRecent++;
  }
  return c;
}

export function lastEvent(p: Person, end = 0) {
  const evs = p.events.filter((e) => e.day <= end);
  return evs[evs.length - 1]!;
}

/** People per bucket, `n` buckets across a range. */
export function series(owner: string | null, r: Range, n: number, source?: string) {
  const len = r.end - r.start + 1;
  const size = len / n;
  const out = Array.from({ length: n }, () => 0);
  const ps = peopleOf(owner, r, source);
  for (const p of ps) {
    // count each person once, on the first day they were active in the range
    const first = p.events.find((e) => inRange(e, r))!;
    const i = Math.min(n - 1, Math.floor((first.day - r.start) / size));
    out[i]!++;
  }
  return out;
}

export function bySource(owner: string | null, r: Range) {
  const m = new Map<string, number>();
  for (const p of peopleOf(owner, r)) m.set(p.source, (m.get(p.source) ?? 0) + 1);
  return m;
}

export function pctChange(cur: number, prev: number): number | null {
  if (prev === 0) return null;
  return Math.round(((cur - prev) / prev) * 100);
}

// ---- client health (the agency's attention ranking) ----
export type Tier = "never" | "follow" | "drop" | "no-leads" | "no-data" | "no-link" | "fine";

export type Health = {
  client: Client;
  tier: Tier;
  rank: number;
  cur: Counts;
  prev: Counts;
  change: number | null;
  reasons: string[];
  headline: string;
  spark: number[]; // previous half then current half
};

const TIER_ORDER: Tier[] = ["never", "follow", "drop", "no-leads", "no-data", "no-link", "fine"];
export const TIER_LABEL: Record<Tier, string> = {
  never: "Never reached",
  follow: "Follow-ups waiting",
  drop: "Leads down",
  "no-leads": "No leads",
  "no-data": "No data yet",
  "no-link": "Not linked",
  fine: "Doing fine",
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function healthOf(client: Client, w: Window, source?: string): Health {
  const cur = countsOf(client.id, w.cur, source);
  const prev = countsOf(client.id, w.prev, source);
  const change = pctChange(cur.people, prev.people);
  const reasons: string[] = [];
  const everData = PEOPLE.some((p) => p.owner === client.id);
  const half = 6;
  const spark = [...series(client.id, w.prev, half, source), ...series(client.id, w.cur, half, source)];
  const span = `the previous ${w.days} days`;

  if (cur.never > 0) {
    reasons.push(
      plural(cur.never, "person never reached", "people never reached") +
        (cur.neverRecent > 0 ? `, ${cur.neverRecent} in the last 7 days` : ""),
    );
  }
  if (cur.follow >= 3) reasons.push(plural(cur.follow, "person waiting on a follow-up", "people waiting on a follow-up"));
  const dropped = change !== null && change <= -40 && prev.people >= 8;
  if (dropped) reasons.push(`Leads down ${-change!}% from ${span} (${cur.people}, was ${prev.people})`);

  let tier: Tier = "fine";
  if (!client.company) {
    tier = "no-link";
    reasons.push("No CallSling company linked yet");
  } else if (!everData) {
    tier = "no-data";
    reasons.push(`Linked ${LINKED_SINCE[client.id] ?? ""}, but no calls or texts have come in yet`);
  } else if (cur.people === 0) {
    tier = "no-leads";
    reasons.length = 0;
    reasons.push(prev.people > 0 ? `No leads in this period, after ${prev.people} in ${span}` : "No leads in this period");
  } else if (cur.never > 0) tier = "never";
  else if (cur.follow >= 3) tier = "follow";
  else if (dropped) tier = "drop";

  const sev =
    tier === "never" ? cur.never * 10 + cur.neverRecent * 15 : tier === "follow" ? cur.follow : tier === "drop" ? -change! : 0;
  const rank = TIER_ORDER.indexOf(tier) * 10000 - sev;
  return { client, tier, rank, cur, prev, change, reasons, headline: reasons[0] ?? "", spark };
}

export function allHealth(w: Window, source?: string) {
  return CLIENTS.map((c) => healthOf(c, w, source)).sort((a, b) => a.rank - b.rank || a.client.name.localeCompare(b.client.name));
}

export const needsAttention = (h: Health) => h.tier !== "fine";
