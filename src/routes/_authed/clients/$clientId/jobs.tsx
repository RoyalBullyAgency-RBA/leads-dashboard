// A Client's Jobs (#228, spec #224 stories 18-28), which prints as the report for Michael. It lays
// out what the Reconciliation module returns (src/lib/reconciliation.ts) over every Lead the
// Client has and every Job held for it, and works out nothing of its own: the headline by status
// with still owed, the matched Jobs with their reasons and flags, the Client's own Jobs and their
// total, and the Leads with no Job yet. The date range (on the Job's created day) and the Source
// are kept in the address, as the Leads view's Source is. The page only reads.
import { Link, createFileRoute } from "@tanstack/react-router";
import { Printer } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { LoadError } from "@/components/message-list";
import { NotAClient } from "@/components/not-a-client";
import { errorMessage, useClientJobs, useClients, useRouting } from "@/hooks/use-routing";
import { formatDollars, type Job } from "@/lib/jobs";
import { everyLead, type Lead } from "@/lib/leads";
import { formatPhone } from "@/lib/messages";
import {
  NO_STATUS,
  reconcile,
  type MatchedJob,
  type Reconciliation,
  type Totals,
} from "@/lib/reconciliation";

// Every key is set, to undefined when the address's value isn't one: the router lays a route's
// search over the address's own ({...raw, ...validated}), so a key left out would come through
// unchecked (as in review 2 of #239, F5).
type JobsSearch = {
  from?: string | undefined;
  to?: string | undefined;
  source?: string | undefined;
};

// A day of the calendar, YYYY-MM-DD: one that parses and names itself back. The shape alone isn't
// enough: 2026-08-32 doesn't parse, so formatting it throws, and 2026-02-30 parses as March 2
// (review 1 of #246, F1).
function isCalendarDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const t = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === value;
}

export const Route = createFileRoute("/_authed/clients/$clientId/jobs")({
  head: () => ({ meta: [{ title: "Jobs · Leads Dashboard" }] }),
  // A day is a calendar day, YYYY-MM-DD; anything else leaves that end of the range open. A
  // Source the Client's Leads don't have falls back to every Source when the page is worked out.
  validateSearch: (search: Record<string, unknown>): JobsSearch => {
    const day = (value: unknown) =>
      typeof value === "string" && isCalendarDay(value) ? value : undefined;
    const source = search["source"];
    return {
      from: day(search["from"]),
      to: day(search["to"]),
      source:
        typeof source === "string" && source
          ? source
          : typeof source === "number"
            ? String(source)
            : undefined,
    };
  },
  component: JobsView,
});

function JobsView() {
  const { session } = Route.useRouteContext();
  const { clientId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const clients = useClients();
  const jobs = useClientJobs(clientId);
  const { routing, error } = useRouting();
  const client = clients.data?.find((c) => c.id === clientId);
  // Leads' "new" is the Leads view's 30 days; nothing here uses it, so the page's first moment does.
  const [now] = useState(() => new Date());

  const view = useMemo(() => {
    if (!routing || !jobs.data) return null;
    const leads = everyLead({
      messages: routing.messagesFor(clientId),
      sourceOf: routing.sourceOf,
      isOurs: routing.isOurs,
      now,
    });
    const sources = [...new Set(leads.map((lead) => lead.source))].sort((a, b) =>
      a.localeCompare(b),
    );
    const source =
      search.source !== undefined && sources.includes(search.source) ? search.source : undefined;
    return {
      sources,
      source,
      result: reconcile({
        leads,
        jobs: jobs.data.map((j) => j.job),
        from: search.from,
        to: search.to,
        source,
      }),
    };
  }, [routing, jobs.data, clientId, now, search.from, search.to, search.source]);

  // A choice set back to its default leaves the address.
  const set = (change: JobsSearch) =>
    void navigate({
      search: (prev) => {
        const next = { ...prev, ...change };
        for (const key of Object.keys(next) as (keyof JobsSearch)[])
          if (!next[key]) delete next[key];
        return next as JobsSearch;
      },
      replace: true,
    });

  let body: ReactNode;
  if (clients.error) body = <LoadError message={errorMessage(clients.error)} />;
  else if (!clients.data) body = <Loading />;
  else if (!client) body = <NotAClient />;
  else if (jobs.error) body = <LoadError message={errorMessage(jobs.error)} />;
  else if (!routing && error) body = <LoadError message={error} />;
  else if (!view || !jobs.data) body = <Loading />;
  else if (jobs.data.length === 0) body = <NoJobs />;
  else
    body = (
      <div className="mx-auto max-w-5xl space-y-6 print:max-w-none print:space-y-4">
        {error && <LoadError message={error} stale />}
        <Filters search={search} sources={view.sources} source={view.source} onChange={set} />
        <Headline totals={view.result.totals} />
        <Matched clientId={clientId} matched={view.result.matched} />
        <Own result={view.result} bySource={view.source !== undefined} />
        <NoJobYet clientId={clientId} leads={view.result.leadsWithNoJob} source={view.source} />
      </div>
    );

  return (
    <AppShell
      session={session}
      view={{ kind: "client", clientId, page: "jobs" }}
      title={client?.name ?? "Client"}
      subtitle={`Its Jobs${client?.jobs_crm ? ` from ${client.jobs_crm}` : ""}, matched to its Leads`}
    >
      {body}
    </AppShell>
  );
}

function Loading() {
  return <p className="text-sm text-zinc-500">Loading…</p>;
}

function NoJobs() {
  return (
    <div className="mx-auto max-w-xl rounded-xl border border-dashed border-zinc-300 bg-white p-8">
      <h2 className="text-lg font-semibold tracking-tight">No Jobs yet</h2>
      <p className="mt-1 text-sm text-zinc-500">
        No Jobs from its Jobs CRM are held for this Client.
      </p>
    </div>
  );
}

// Housecall Pro's statuses, readably; any other CRM's word is shown with a capital.
const STATUS_WORDS: Record<string, string> = {
  "complete rated": "Completed, rated",
  "complete unrated": "Completed, unrated",
  scheduled: "Scheduled",
  "in progress": "In progress",
  "needs scheduling": "Needs scheduling",
  unscheduled: "Unscheduled",
  "user canceled": "Canceled by user",
  "pro canceled": "Canceled by pro",
};

function statusWords(status: string | null): string {
  if (status === null) return NO_STATUS;
  return STATUS_WORDS[status] ?? status.charAt(0).toUpperCase() + status.slice(1);
}

const jobsCount = (n: number) => `${n} Job${n === 1 ? "" : "s"}`;

// A Central day, YYYY-MM-DD, as "Aug 7, 2026".
const DAY = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});
const dayWords = (day: string) => DAY.format(new Date(`${day}T00:00:00Z`));

// The filters as chosen, in words, which the printed report carries.
function chosenWords(search: JobsSearch, source: string | undefined): string {
  const { from, to } = search;
  const dates =
    from && to
      ? `Jobs created ${dayWords(from)} to ${dayWords(to)}`
      : from
        ? `Jobs created from ${dayWords(from)}`
        : to
          ? `Jobs created up to ${dayWords(to)}`
          : "Every Job";
  return `${dates}, from ${source ?? "every Source"}`;
}

function Filters({
  search,
  sources,
  source,
  onChange,
}: {
  search: JobsSearch;
  sources: string[];
  source: string | undefined;
  onChange: (change: JobsSearch) => void;
}) {
  const field = "rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <label className="flex flex-col gap-1 text-xs font-medium text-zinc-600">
          Created from
          <input
            type="date"
            className={field}
            value={search.from ?? ""}
            onChange={(e) => onChange({ from: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-zinc-600">
          Created to
          <input
            type="date"
            className={field}
            value={search.to ?? ""}
            onChange={(e) => onChange({ to: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-zinc-600">
          Source
          <select
            className={field}
            value={source ?? ""}
            onChange={(e) => onChange({ source: e.target.value })}
          >
            <option value="">Every Source</option>
            {sources.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => window.print()}
          className="ml-auto inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-800"
        >
          <Printer className="size-4" aria-hidden />
          Print the report
        </button>
      </div>
      <p className="text-sm text-zinc-600 print:text-base print:text-zinc-900">
        {chosenWords(search, source)}
      </p>
    </div>
  );
}

function Section({
  title,
  note,
  className,
  children,
}: {
  title: string;
  note?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={`overflow-hidden rounded-xl border border-zinc-300 bg-white shadow-sm print:break-inside-auto print:rounded-none print:border-0 print:shadow-none ${className ?? ""}`}
    >
      <header className="flex items-baseline justify-between gap-2 border-b border-zinc-200 bg-zinc-50 px-5 py-3 print:bg-white print:px-0">
        <h2 className="font-semibold tracking-tight">{title}</h2>
        {note && <span className="text-xs text-zinc-500">{note}</span>}
      </header>
      <div className="p-5 print:px-0 print:py-3">{children}</div>
    </section>
  );
}

function Figure({ totals }: { totals: Totals }) {
  return (
    <p className="flex items-baseline gap-4">
      <span className="text-2xl font-semibold tabular-nums">{jobsCount(totals.jobs)}</span>
      <span className="text-2xl font-semibold tabular-nums">
        {formatDollars(totals.amountCents)}
      </span>
    </p>
  );
}

function Headline({ totals }: { totals: Reconciliation["totals"] }) {
  return (
    <Section title="Jobs from our Leads" note="Matched to a Lead by a phone number">
      <Figure totals={totals.overall} />
      {totals.byStatus.length > 0 && (
        <table className="mt-4 w-full max-w-lg text-sm" aria-label="By status">
          <tbody>
            {totals.byStatus.map((row) => (
              <tr key={row.status} className="border-t border-zinc-100">
                <th scope="row" className="py-1.5 pr-4 text-left font-normal text-zinc-700">
                  {statusWords(row.status === NO_STATUS ? null : row.status)}
                </th>
                <td className="py-1.5 pr-4 text-right tabular-nums">{row.jobs}</td>
                <td className="py-1.5 text-right tabular-nums">{formatDollars(row.amountCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="mt-3 flex max-w-lg justify-between border-t border-zinc-300 pt-2 text-sm font-medium">
        Still owed
        <span className="tabular-nums">{formatDollars(totals.overall.owedCents)}</span>
      </p>
    </Section>
  );
}

const CREATED = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  month: "short",
  day: "numeric",
  year: "numeric",
});

function createdWords(job: Job): string {
  return job.createdAt ? `Created ${CREATED.format(job.createdAt)}` : "No created date";
}

function JobLine({ job }: { job: Job }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span className="font-medium">{job.customerName ?? "No name"}</span>
      <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700 print:border print:border-zinc-300 print:bg-white">
        {statusWords(job.status)}
      </span>
      <span className="text-xs text-zinc-500">{createdWords(job)}</span>
      <span className="ml-auto text-right tabular-nums">
        {job.amountCents === null ? "No amount" : formatDollars(job.amountCents)}
        {job.owedCents !== null && job.owedCents > 0 && (
          <span className="ml-2 text-xs text-amber-800">
            {formatDollars(job.owedCents)} still owed
          </span>
        )}
      </span>
    </div>
  );
}

function LeadLink({ clientId, lead }: { clientId: string; lead: Lead }) {
  return (
    <Link
      to="/clients/$clientId"
      params={{ clientId }}
      search={{ lead: lead.key }}
      className="font-medium text-zinc-800 underline underline-offset-2 hover:text-zinc-950 print:no-underline"
    >
      {formatPhone(lead.phoneNumber)}
    </Link>
  );
}

function Matched({ clientId, matched }: { clientId: string; matched: MatchedJob[] }) {
  return (
    <Section title="Matched Jobs" note="The newest created first">
      {matched.length === 0 ? (
        <p className="text-sm text-zinc-500">No Job matches a Lead here.</p>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {matched.map((m) => (
            <li
              key={`${m.job.jobsCrm} ${m.job.crmJobId}`}
              className="py-3 first:pt-0 last:pb-0 print:break-inside-avoid"
            >
              <JobLine job={m.job} />
              <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm text-zinc-600">
                <span>{m.leads.length > 1 ? `matches ${m.leads.length} Leads:` : "Its Lead:"}</span>
                {m.leads.map((lead, i) => (
                  <span key={lead.key}>
                    <LeadLink clientId={clientId} lead={lead} />
                    {i < m.leads.length - 1 && ","}
                  </span>
                ))}
              </p>
              <p className="mt-1 text-sm text-zinc-700">{m.reason}</p>
              {(m.flags.createdBeforeFirstMessage || m.flags.alreadyCustomer) && (
                <p className="mt-1.5 flex flex-wrap gap-1.5">
                  {m.flags.createdBeforeFirstMessage && (
                    <Flag>Created before their first Message</Flag>
                  )}
                  {m.flags.alreadyCustomer && <Flag>Already a customer</Flag>}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Flag({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900 print:border print:border-amber-700 print:bg-white">
      {children}
    </span>
  );
}

function Own({ result, bySource }: { result: Reconciliation; bySource: boolean }) {
  return (
    <Section title="The Client's own Jobs" note="No Lead's number is on them">
      {bySource ? (
        <p className="text-sm text-zinc-500">
          A Source's Jobs are only its Leads': the Client's own aren't counted for one.
        </p>
      ) : (
        <>
          <Figure totals={result.ownTotals} />
          {result.own.length > 0 && (
            <ul className="mt-4 divide-y divide-zinc-100 print:hidden">
              {result.own.map((job) => (
                <li key={`${job.jobsCrm} ${job.crmJobId}`} className="py-2.5 text-sm">
                  <JobLine job={job} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Section>
  );
}

// The list is the chosen Source's Leads when one is chosen, so its words say so: an empty list
// for one Source says nothing of the Client's other Leads (review 1 of #246, F2).
function NoJobYet({
  clientId,
  leads,
  source,
}: {
  clientId: string;
  leads: Lead[];
  source: string | undefined;
}) {
  return (
    <Section
      title="Leads with no Job yet"
      note={source === undefined ? "Every Lead the Client has" : `Leads from ${source}`}
      className="print:hidden"
    >
      {leads.length === 0 ? (
        <p className="text-sm text-zinc-500">
          {source === undefined
            ? "Every Lead has a Job."
            : `No Lead from ${source} is without a Job.`}
        </p>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {leads.map((lead) => (
            <li key={lead.key} className="flex flex-wrap items-baseline gap-x-3 py-2.5 text-sm">
              <LeadLink clientId={clientId} lead={lead} />
              <span className="text-xs text-zinc-500">{lead.source}</span>
              <span className="w-full text-zinc-600 sm:w-auto">{lead.sentence}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
