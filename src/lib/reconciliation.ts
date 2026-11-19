// A Client's Jobs matched to its Leads (#227, spec #224 stories 11-17, by #34's rule), worked out
// on read like the Leads themselves: nothing is stored. A Job is a Lead's when one of its phones,
// read as ten digits, is the Lead's number, whenever either happened. A Job whose phones are
// several Leads' is all of theirs, labelled, and counted once. Flags are shown, never filtered on.
// Plain code with relative imports, so the answer-key script runs it under Node too
// (scripts/check-michael-audit.mjs).
//
// A Job's email isn't matched yet: a Lead is a CallSling caller, and holds no email.
import type { Job, JobPhone } from "./jobs.ts";
import type { Lead } from "./leads.ts";
import { formatPhone, tenDigits } from "./messages.ts";

export type JobFlags = {
  // Created before the first Message the app holds from its Lead (the earliest, for several).
  createdBeforeFirstMessage: boolean;
  // Another Job of the same CRM customer was created before that first Message.
  alreadyCustomer: boolean;
};

export type MatchedJob = {
  job: Job;
  // Its Leads, the earliest first Message first.
  leads: Lead[];
  // One line per Lead, joined: which phone on the Job, which first Message, on which number.
  reason: string;
  // "matches 2 Leads: (555) 000-0102, (555) 000-0101", or null for one Lead.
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
  const byNumber = new Map<string, Lead[]>();
  for (const lead of leads) {
    const number = lead.callerNumber && tenDigits(lead.callerNumber);
    if (!number) continue;
    byNumber.set(number, [...(byNumber.get(number) ?? []), lead]);
  }

  const matched: MatchedJob[] = [];
  const own: Job[] = [];
  const withJob = new Set<Lead>();
  for (const job of jobs) {
    const found = new Map<Lead, JobPhone>();
    for (const phone of job.phones) {
      for (const lead of (phone.tenDigits && byNumber.get(phone.tenDigits)) || []) {
        if (!found.has(lead)) found.set(lead, phone);
      }
    }
    if (found.size === 0) {
      own.push(job);
      continue;
    }
    const theirs = [...found.entries()].sort(
      ([a], [b]) => firstOf(a).at.getTime() - firstOf(b).at.getTime(),
    );
    theirs.forEach(([lead]) => withJob.add(lead));
    const firstMessageAt = firstOf(theirs[0]![0]).at;
    matched.push({
      job,
      leads: theirs.map(([lead]) => lead),
      reason: theirs.map(([lead, phone]) => reasonOf(lead, phone)).join("; "),
      label:
        theirs.length > 1
          ? `matches ${theirs.length} Leads: ${theirs.map(([lead]) => formatPhone(lead.callerNumber)).join(", ")}`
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

// A Lead's Messages are newest first.
function firstOf(lead: Lead) {
  return lead.messages.at(-1)!;
}

function before(job: Job, at: Date): boolean {
  return job.createdAt !== null && job.createdAt.getTime() < at.getTime();
}

const KIND = { mobile: "Mobile", home: "Home", work: "Work" } as const;

// "Home phone (555) 000-0101 first called Oct 5 on (555) 000-0900".
function reasonOf(lead: Lead, phone: JobPhone): string {
  const first = firstOf(lead);
  const verb = first.channel === "text" ? "texted" : "called";
  const on = first.trackingNumber ? ` on ${formatPhone(first.trackingNumber)}` : "";
  return `${KIND[phone.kind]} phone ${formatPhone(phone.given)} first ${verb} ${DATE.format(first.at)}${on}`;
}
