// The transcription split test's choosing and scoring (#234), kept apart from
// scripts/transcription-split-test.mjs so the tests drive them on made-up calls. Nothing here
// reads, writes or prints a caller's words: the script keeps texts in the ignored folder and
// prints only the counts these return.

// --- Choosing the recordings ---------------------------------------------------------------------

export type Candidate = { callId: string; seconds: number; status: string | null };

export type PickOptions = {
  count?: number;
  longSeconds?: number;
  minSeconds?: number;
  longCount?: number;
};

// The calls to test, by length and answered status only: answered calls of at least minSeconds
// (shorter ones are rarely a conversation), the longCount longest of those over longSeconds, and
// the rest spread evenly over the lengths in between, so short, middling and long calls all count.
export function pickRecordings(
  candidates: Candidate[],
  { count = 20, longSeconds = 600, minSeconds = 60, longCount = 2 }: PickOptions = {},
): Candidate[] {
  const answered = candidates
    .filter((c) => isAnswered(c.status) && c.seconds >= minSeconds)
    .sort((a, b) => a.seconds - b.seconds || a.callId.localeCompare(b.callId));
  const long = answered.filter((c) => c.seconds > longSeconds);
  if (long.length === 0) {
    throw new Error(
      `No stored answered recording is over ${longSeconds / 60} minutes; the test needs one.`,
    );
  }
  if (answered.length < count) {
    throw new Error(
      `Only ${answered.length} stored answered recordings of ${minSeconds} s or more; the test needs ${count}.`,
    );
  }
  const longest = long.slice(-Math.min(longCount, long.length));
  const rest = answered.filter((c) => !longest.includes(c));
  const wanted = count - longest.length;
  const spread: Candidate[] = [];
  for (let i = 0; i < wanted; i++) {
    spread.push(rest[Math.round(((i + 0.5) * rest.length) / wanted - 0.5)]!);
  }
  return [...spread, ...longest];
}

// As the Leads page reads CallSling's status (src/lib/leads.ts).
export function isAnswered(status: string | null): boolean {
  const s = (status ?? "").toLowerCase();
  return s === "completed" || s === "recording";
}

// --- What a transcript says ----------------------------------------------------------------------

export type Entities = { phones: string[]; names: string[]; streets: string[] };

const DIGIT_WORDS: Record<string, string> = {
  zero: "0",
  oh: "0",
  o: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
};

const PHONE = /(?<!\d)(?:\+?1[\s.-]*)?\(?(\d{3})\)?[\s.,-]*(\d{3})[\s.,-]*(\d{4})(?!\d)/g;

const NAME_CUE =
  /\b(?:my name is|my name's|name is|this is|i'm|i am|it's|speaking with|talking to|ask for|spell(?:ed|s)? (?:it|that))\s+((?:[A-Z][a-z'-]+)(?:\s+[A-Z][a-z'-]+)?)/g;
// Capitalised words a cue is often followed by that aren't names.
const NOT_NAMES = new Set(
  "i the a an hello hi yes yeah no okay ok good great just calling about from with not sure so well sorry thanks thank going gonna here there".split(
    " ",
  ),
);

const STREET_SUFFIXES: Record<string, string> = {
  street: "st",
  st: "st",
  avenue: "ave",
  ave: "ave",
  road: "rd",
  rd: "rd",
  drive: "dr",
  dr: "dr",
  lane: "ln",
  ln: "ln",
  court: "ct",
  ct: "ct",
  boulevard: "blvd",
  blvd: "blvd",
  way: "way",
  place: "pl",
  pl: "pl",
  circle: "cir",
  cir: "cir",
  parkway: "pkwy",
  pkwy: "pkwy",
  highway: "hwy",
  hwy: "hwy",
  terrace: "ter",
  ter: "ter",
  trail: "trl",
  trl: "trl",
};
const STREET = new RegExp(
  `\\b(\\d{1,6})\\s+((?:(?:[A-Za-z][\\w'.-]*|\\d+(?:st|nd|rd|th))\\s+){1,3}?)(${Object.keys(STREET_SUFFIXES).join("|")})\\b`,
  "gi",
);

// Phone numbers (ten digits, spoken digits included), names after a cue such as "my name is",
// and street addresses (a number, up to three words or ordinals and a street type), each normalised so two
// transcripts that heard the same thing agree.
export function entitiesOf(text: string): Entities {
  const digits = spokenDigits(text);
  const phones = new Set<string>();
  for (const m of digits.matchAll(PHONE)) phones.add(`${m[1]}${m[2]}${m[3]}`);
  const names = new Set<string>();
  for (const m of text.matchAll(NAME_CUE)) {
    const words = m[1]!.split(/\s+/).filter((w) => !NOT_NAMES.has(w.toLowerCase()));
    if (words.length && !NOT_NAMES.has(m[1]!.split(/\s+/)[0]!.toLowerCase())) {
      names.add(words.join(" ").toLowerCase());
    }
  }
  const streets = new Set<string>();
  for (const m of digits.matchAll(STREET)) {
    const words = m[2]!.trim().toLowerCase().replace(/[.,]/g, "");
    streets.add(`${m[1]} ${words} ${STREET_SUFFIXES[m[3]!.toLowerCase()]}`);
  }
  return { phones: [...phones].sort(), names: [...names].sort(), streets: [...streets].sort() };
}

// Runs of three or more spoken digits ("five five five, one two...") written as digits.
function spokenDigits(text: string): string {
  const word = Object.keys(DIGIT_WORDS).join("|");
  const run = new RegExp(`\\b(?:${word})(?:[\\s,.-]+(?:${word})){2,}\\b`, "gi");
  return text.replace(run, (found) =>
    found
      .split(/[\s,.-]+/)
      .map((w) => DIGIT_WORDS[w.toLowerCase()] ?? "")
      .join(""),
  );
}

export type Labels = { speakers: string[]; turns: number; first: string | null };

const LABEL =
  /^\s*[*_]*\s*(caller|business|speaker\s*\d+|agent|customer|receptionist)\s*[*_]*\s*:/i;

// The speaker labels a transcript starts its lines with.
export function labelsOf(text: string): Labels {
  const seen: string[] = [];
  let turns = 0;
  let first: string | null = null;
  for (const line of text.split(/\r?\n/)) {
    const m = LABEL.exec(line);
    if (!m) continue;
    const who = m[1]!
      .replace(/\s+/g, " ")
      .toLowerCase()
      .replace(/^\w/, (c) => c.toUpperCase());
    turns++;
    first ??= who;
    if (!seen.includes(who)) seen.push(who);
  }
  return { speakers: seen, turns, first };
}

// --- The reference -------------------------------------------------------------------------------

export const DRAFT = "draft, not yet checked by Stefan";

export type ReferenceCall = Entities & { firstSpeaker: string | null };
export type Reference = { status: string; note: string; calls: Record<string, ReferenceCall> };

// A first reference from the transcripts' agreement: whatever at least two of them heard, and the
// first speaker the Caller/Business transcript names. Marked as a draft until Stefan checks it.
export function draftReference(texts: Record<string, Record<string, string>>): Reference {
  const calls: Record<string, ReferenceCall> = {};
  for (const [callId, bySource] of Object.entries(texts)) {
    const found = Object.values(bySource).map(entitiesOf);
    const agreed = (key: keyof Entities) => {
      const votes = new Map<string, number>();
      for (const e of found) for (const v of e[key]) votes.set(v, (votes.get(v) ?? 0) + 1);
      return [...votes]
        .filter(([, n]) => n >= 2)
        .map(([v]) => v)
        .sort();
    };
    const labelled = Object.values(bySource)
      .map(labelsOf)
      .find((l) => l.speakers.includes("Caller") || l.speakers.includes("Business"));
    calls[callId] = {
      phones: agreed("phones"),
      names: agreed("names"),
      streets: agreed("streets"),
      firstSpeaker: labelled?.first ?? null,
    };
  }
  return {
    status: DRAFT,
    note:
      "Each call's phone numbers, names and street names as at least two transcripts heard them, and " +
      "who speaks first (Caller or Business). Correct them against the recordings, then change status " +
      'to "checked by Stefan" and run the score again.',
    calls,
  };
}

// --- Scoring -------------------------------------------------------------------------------------

export type Tally = { reference: number; matched: number; missed: number; extra: number };
export type ArmScore = {
  calls: number;
  phones: Tally;
  names: Tally;
  streets: Tally;
  // Calls whose transcript names at least two speakers; and of those with a first speaker in the
  // reference, how many name Caller or Business and the right one first.
  labelsPresent: number;
  labelsChecked: number;
  labelsRight: number;
};

// One arm against the reference, over the calls it has a text for: counts only.
export function scoreArm(texts: Record<string, string>, reference: Reference): ArmScore {
  const tally = (): Tally => ({ reference: 0, matched: 0, missed: 0, extra: 0 });
  const score: ArmScore = {
    calls: 0,
    phones: tally(),
    names: tally(),
    streets: tally(),
    labelsPresent: 0,
    labelsChecked: 0,
    labelsRight: 0,
  };
  for (const [callId, text] of Object.entries(texts)) {
    const ref = reference.calls[callId];
    if (!ref) continue;
    score.calls++;
    const found = entitiesOf(text);
    for (const key of ["phones", "names", "streets"] as const) {
      const heard = new Set(found[key]);
      const truth = new Set(ref[key]);
      const t = score[key];
      t.reference += truth.size;
      for (const v of truth) {
        if (heard.has(v)) t.matched++;
        else t.missed++;
      }
      for (const v of heard) if (!truth.has(v)) t.extra++;
    }
    const labels = labelsOf(text);
    if (labels.speakers.length >= 2) score.labelsPresent++;
    if (ref.firstSpeaker) {
      score.labelsChecked++;
      const named = labels.speakers.includes("Caller") && labels.speakers.includes("Business");
      if (named && labels.first === ref.firstSpeaker) score.labelsRight++;
    }
  }
  return score;
}

// Numbers in the gateway's usage objects, summed by their path (prompt_tokens, seconds, ...).
export function sumUsage(usages: unknown[]): Record<string, number> {
  const total: Record<string, number> = {};
  const walk = (value: unknown, path: string) => {
    if (typeof value === "number" && Number.isFinite(value))
      total[path] = (total[path] ?? 0) + value;
    else if (value && typeof value === "object" && !Array.isArray(value)) {
      for (const [k, v] of Object.entries(value)) walk(v, path ? `${path}.${k}` : k);
    }
  };
  for (const usage of usages) walk(usage, "");
  return total;
}
