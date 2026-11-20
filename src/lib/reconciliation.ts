// A Client's Jobs matched to its Leads (#227, spec #224 stories 11-17, by #34's rule), worked out
// on read like the Leads themselves: nothing is stored. A Job is a Lead's when one of its phones
// and the Lead's number read the same as phoneMatchDigits (src/lib/phone-match.ts), whenever either
// happened. A Job whose phones are several people's is all of theirs, labelled, and counted once.
// Flags are shown, never filtered on.
//
// A person is one number as phoneMatchDigits reads it. The Leads module keys a Lead by the number
// as stored, so one caller written +1 and as ten digits is two Lead objects; here they are one
// Lead: counted, labelled and given a reason once, from their first contact across them.
//
// Every person matches, whoever was in touch first (#224, amended 2026-11-20): someone the Client
// only called or texted out to from a Royal Bully number is a Lead, and their Job is ours, labelled
// by its reason ("the Client called them from ..."). A person's first contact is the Leads module's
// (firstContactOf): their first inbound Message, or the Client's first outbound one when they never
// called or texted. It is the one reading for the reason, firstMessageAt, the flags and the Source
// slice, which takes the Lead's own `source`, the Leads page's. A reason names the tracking number
// only when that Message has one.
// Plain code with relative imports, so the answer-key script runs it under Node too
// (scripts/check-michael-audit.mjs).
//
// A Job's email isn't matched yet: a Lead is a CallSling caller, and holds no email.
import type { Job, JobPhone } from "./jobs.ts";
import type { Lead } from "./leads.ts";
import { directionOf, formatPhone } from "./messages.ts";
import { phoneMatchDigits } from "./phone-match.ts";

export type JobFlags = {
  // Created before its Lead's first contact (the earliest, for several).
  createdBeforeFirstMessage: boolean;
  // Another Job of the same CRM customer was created before that first contact.
  alreadyCustomer: boolean;
};

export type MatchedJob = {
  job: Job;
  // Its Leads, the earliest first Message first: every Lead object, so one person written two ways
  // is both of theirs.
  leads: Lead[];
  // One line per person, joined: which phone on the Job, and its first contact, on which number.
  reason: string;
  // "matches 2 Leads: (555) 000-0102, (555) 000-0101", one per person, or null for one person.
  label: string | null;
  firstMessageAt: Date;
  flags: JobFlags;
};

export type Totals = { jobs: number; amountCents: number; owedCents: number };
export type StatusTotals = Totals & { status: string };

export type Reconciliation = {
  // In the order the Jobs came, as readJobs gives them: the newest created first.
  matched: MatchedJob[];
  // The Client's own Jobs: no Lead's.
  own: Job[];
  // Leads none of the Client's Jobs matched, whatever the date range.
  leadsWithNoJob: Lead[];
  // The matched Jobs': per status, as the CRM words it, the most Jobs first, and overall.
  totals: { byStatus: StatusTotals[]; overall: Totals };
};

// The words for a Job with no status, as a status heading.
export const NO_STATUS = "No status";

const DATE = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  month: "short",
  day: "numeric",
});

export function reconcile({
  leads,
  jobs,
  from,
  to,
  source,
}: {
  leads: Lead[];
  jobs: Job[];
  // Central days, YYYY-MM-DD, inclusive, on the Job's created day.
  from?: string | undefined;
  to?: string | undefined;
  // A Source: only its Leads' Jobs, and its Leads with no Job. The Client's own have none.
  source?: string | undefined;
}): Reconciliation {
  const people = new Map<string, Person>();
  for (const lead of leads) {
    const number = lead.phoneNumber && phoneMatchDigits(lead.phoneNumber);
    if (!number) continue;
    const person = people.get(number);
    if (!person) {
      people.set(number, { leads: [lead], first: lead });
      continue;
    }
    person.leads.push(lead);
    if (earlierContact(lead, person.first)) person.first = lead;
  }

  const matched: MatchedJob[] = [];
  const own: Job[] = [];
  const withJob = new Set<Lead>();
  // Each matched Job's people, by the Lead holding each one's first contact.
  const theirFirsts = new Map<MatchedJob, Lead[]>();
  for (const job of jobs) {
    const found = new Map<Person, JobPhone>();
    for (const phone of job.phones) {
      const person = phone.tenDigits ? people.get(phone.tenDigits) : undefined;
      if (person && !found.has(person)) found.set(person, phone);
    }
    if (found.size === 0) {
      own.push(job);
      continue;
    }
    const theirs = [...found.entries()].sort(
      ([a], [b]) => a.first.firstContact.at.getTime() - b.first.firstContact.at.getTime(),
    );
    const theirLeads = theirs.flatMap(([person]) =>
      [...person.leads].sort((a, b) => firstOf(a).at.getTime() - firstOf(b).at.getTime()),
    );
    theirLeads.forEach((lead) => withJob.add(lead));
    const firstMessageAt = theirs[0]![0].first.firstContact.at;
    const one: MatchedJob = {
      job,
      leads: theirLeads,
      reason: theirs.map(([person, phone]) => reasonOf(person.first, phone)).join("; "),
      label:
        theirs.length > 1
          ? `matches ${theirs.length} Leads: ${theirs.map(([person]) => formatPhone(person.first.phoneNumber)).join(", ")}`
          : null,
      firstMessageAt,
      flags: {
        createdBeforeFirstMessage: before(job, firstMessageAt),
        alreadyCustomer: jobs.some(
          (other) =>
            other !== job &&
            job.crmCustomerId !== null &&
            other.crmCustomerId === job.crmCustomerId &&
            before(other, firstMessageAt),
        ),
      },
    };
    matched.push(one);
    theirFirsts.set(
      one,
      theirs.map(([person]) => person.first),
    );
  }

  const inRange = (job: Job) =>
    (from === undefined || (job.createdDay !== null && job.createdDay >= from)) &&
    (to === undefined || (job.createdDay !== null && job.createdDay <= to));
  const ofSource = (lead: Lead) => source === undefined || lead.source === source;
  // A Job is in a Source's slice when one of its people's first contact came through it.
  const shown = matched.filter((m) => inRange(m.job) && theirFirsts.get(m)!.some(ofSource));
  return {
    matched: shown,
    own: source === undefined ? own.filter(inRange) : [],
    leadsWithNoJob: leads.filter((lead) => !withJob.has(lead) && ofSource(lead)),
    totals: totalsOf(shown.map((m) => m.job)),
  };
}

function totalsOf(jobs: Job[]): Reconciliation["totals"] {
  const add = (totals: Totals, job: Job) => {
    totals.jobs++;
    totals.amountCents += job.amountCents ?? 0;
    totals.owedCents += job.owedCents ?? 0;
  };
  const overall: Totals = { jobs: 0, amountCents: 0, owedCents: 0 };
  const byStatus = new Map<string, StatusTotals>();
  for (const job of jobs) {
    const status = job.status ?? NO_STATUS;
    const row = byStatus.get(status) ?? { status, jobs: 0, amountCents: 0, owedCents: 0 };
    add(row, job);
    add(overall, job);
    byStatus.set(status, row);
  }
  return {
    byStatus: [...byStatus.values()].sort(
      (a, b) => b.jobs - a.jobs || a.status.localeCompare(b.status),
    ),
    overall,
  };
}

// One person, as phoneMatchDigits reads their number: every Lead object with it, and the one
// holding their first contact.
type Person = { leads: Lead[]; first: Lead };

// Whether a Lead object's first contact is earlier than another's of the same person: an inbound
// one is the person's own, and comes before any the Client made, as firstContactOf reads one Lead.
function earlierContact(a: Lead, b: Lead): boolean {
  const aIn = directionOf(a.firstContact) === "inbound";
  const bIn = directionOf(b.firstContact) === "inbound";
  if (aIn !== bIn) return aIn;
  return a.firstContact.at.getTime() < b.firstContact.at.getTime();
}

// A Lead's Messages are newest first.
function firstOf(lead: Lead) {
  return lead.messages.at(-1)!;
}

function before(job: Job, at: Date): boolean {
  return job.createdAt !== null && job.createdAt.getTime() < at.getTime();
}

const KIND = { mobile: "Mobile", home: "Home", work: "Work" } as const;

// "Home phone (555) 000-0101 first called Oct 5 on (555) 000-0900", or, for someone who never
// called or texted, "Home phone (555) 000-0101: the Client called them from (555) 000-0900 on Oct 5".
function reasonOf(lead: Lead, phone: JobPhone): string {
  const first = lead.firstContact;
  const verb = first.channel === "text" ? "texted" : "called";
  const given = `${KIND[phone.kind]} phone ${formatPhone(phone.given)}`;
  if (directionOf(first) === "outbound") {
    // The Royal Bully number is whichever of the Message's two isn't the person's.
    const ours = [first.trackingNumber, first.callerNumber].find(
      (n) => n !== null && n !== lead.phoneNumber,
    );
    const from = ours ? ` from ${formatPhone(ours)}` : "";
    return `${given}: the Client ${verb} them${from} on ${DATE.format(first.at)}`;
  }
  const on = first.trackingNumber ? ` on ${formatPhone(first.trackingNumber)}` : "";
  return `${given} first ${verb} ${DATE.format(first.at)}${on}`;
}
