// A Client's Jobs matched to its Leads (#227, spec #224 stories 11-17, by #34's rule), worked out
// on read like the Leads themselves: nothing is stored. A Job is a Lead's when one of its phones
// and the Lead's number read the same as phoneMatchDigits (src/lib/phone-match.ts), whenever either
// happened. A Job whose phones are several people's is all of theirs, labelled, and counted once.
// Flags are shown, never filtered on.
//
// A person is one number as phoneMatchDigits reads it. The Leads module keys a Lead by the number
// as stored, so one caller written +1 and as ten digits is two Lead objects; here they are one
// Lead: counted, labelled and given a reason once, from the earliest of their Messages.
//
// A Match needs the person to have contacted a number Royal Bully owns (#224 story 12; #223: "as
// long as They contacted us too"). A Lead also holds the Client's calls and texts out, which
// CallSling delivers too, so a person matches only once one of their Lead objects holds an inbound
// Message (directionOf), and their first Message is their earliest inbound one. A reason names the
// tracking number only when that Message has one.
// Plain code with relative imports, so the answer-key script runs it under Node too
// (scripts/check-michael-audit.mjs).
//
// A Job's email isn't matched yet: a Lead is a CallSling caller, and holds no email.
import type { Job, JobPhone } from "./jobs.ts";
import type { Lead } from "./leads.ts";
import type { Message } from "./messages.ts";
import { directionOf, formatPhone } from "./messages.ts";
import { phoneMatchDigits } from "./phone-match.ts";

export type JobFlags = {
  // Created before the first Message the app holds from its Lead (the earliest, for several).
  createdBeforeFirstMessage: boolean;
  // Another Job of the same CRM customer was created before that first Message.
  alreadyCustomer: boolean;
};

export type MatchedJob = {
  job: Job;
  // Its Leads, the earliest first Message first: every Lead object, so one person written two ways
  // is both of theirs.
  leads: Lead[];
  // One line per person, joined: which phone on the Job, which first Message, on which number.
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
  // The Client's own Jobs', as shown: the report's "and the Client's own" line.
  ownTotals: Totals;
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
    const person = people.get(number) ?? { leads: [], first: null };
    person.leads.push(lead);
    const first = firstInboundOf(lead);
    if (first && (!person.first || first.at.getTime() < person.first.at.getTime()))
      person.first = first;
    people.set(number, person);
  }
  const contacted = new Map<string, ContactedPerson>();
  for (const [number, person] of people) {
    if (person.first) contacted.set(number, { leads: person.leads, first: person.first });
  }

  const matched: MatchedJob[] = [];
  const own: Job[] = [];
  const withJob = new Set<Lead>();
  for (const job of jobs) {
    const found = new Map<ContactedPerson, JobPhone>();
    for (const phone of job.phones) {
      const person = phone.tenDigits ? contacted.get(phone.tenDigits) : undefined;
      if (person && !found.has(person)) found.set(person, phone);
    }
    if (found.size === 0) {
      own.push(job);
      continue;
    }
    const theirs = [...found.entries()].sort(
      ([a], [b]) => a.first.at.getTime() - b.first.at.getTime(),
    );
    const theirLeads = theirs.flatMap(([person]) =>
      [...person.leads].sort((a, b) => firstOf(a).at.getTime() - firstOf(b).at.getTime()),
    );
    theirLeads.forEach((lead) => withJob.add(lead));
    const firstMessageAt = theirs[0]![0].first.at;
    matched.push({
      job,
      leads: theirLeads,
      reason: theirs.map(([person, phone]) => reasonOf(person.first, phone)).join("; "),
      label:
        theirs.length > 1
          ? `matches ${theirs.length} Leads: ${theirs.map(([person]) => formatPhone(person.first.callerNumber)).join(", ")}`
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
    });
  }

  const inRange = (job: Job) =>
    (from === undefined || (job.createdDay !== null && job.createdDay >= from)) &&
    (to === undefined || (job.createdDay !== null && job.createdDay <= to));
  const ofSource = (lead: Lead) => source === undefined || lead.source === source;
  const shown = matched.filter((m) => inRange(m.job) && m.leads.some(ofSource));
  const ownShown = source === undefined ? own.filter(inRange) : [];
  return {
    matched: shown,
    own: ownShown,
    leadsWithNoJob: leads.filter((lead) => !withJob.has(lead) && ofSource(lead)),
    totals: totalsOf(shown.map((m) => m.job)),
    ownTotals: totalsOf(ownShown).overall,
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

// One person, as phoneMatchDigits reads their number: every Lead object with it, and the earliest
// of their inbound Messages, or null when they never contacted us.
type Person = { leads: Lead[]; first: Message | null };
type ContactedPerson = { leads: Lead[]; first: Message };

// A Lead's Messages are newest first.
function firstOf(lead: Lead) {
  return lead.messages.at(-1)!;
}

function firstInboundOf(lead: Lead): Message | null {
  for (let i = lead.messages.length - 1; i >= 0; i--) {
    if (directionOf(lead.messages[i]!) === "inbound") return lead.messages[i]!;
  }
  return null;
}

function before(job: Job, at: Date): boolean {
  return job.createdAt !== null && job.createdAt.getTime() < at.getTime();
}

const KIND = { mobile: "Mobile", home: "Home", work: "Work" } as const;

// "Home phone (555) 000-0101 first called Oct 5 on (555) 000-0900".
function reasonOf(first: Message, phone: JobPhone): string {
  const verb = first.channel === "text" ? "texted" : "called";
  const on = first.trackingNumber ? ` on ${formatPhone(first.trackingNumber)}` : "";
  return `${KIND[phone.kind]} phone ${formatPhone(phone.given)} first ${verb} ${DATE.format(first.at)}${on}`;
}
