// A Client's view (#28), for analysis: its Leads over the last 30 days, or a range of days, laid
// out as variant F of #39's prototype (#51). Which Messages are its comes from the CallSling links
// (#27, "Routing"); Messages no link claims wait in Unassigned instead. The range (review 1 of
// #239), picked Source (#32), tab and open Lead are kept in the address, so a view can be linked
// to and the back button undoes a choice. What feeds the Client sits at the bottom.
import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { ClientFlag } from "@/components/client-flag";
import { ClientLeadsView, Panel, type LeadsTab } from "@/components/client-leads";
import { LoadError } from "@/components/message-list";
import { NotAClient } from "@/components/not-a-client";
import { errorMessage, useCallSlingCompanies, useClients, useRouting } from "@/hooks/use-routing";
import type { CallSlingCompany } from "@/lib/clients";
import { PERIOD_DAYS, clientLeads, dayLabel, heldPeriod, periodOf } from "@/lib/leads";
import { FEEDS, feedCounts, type Feed, type FeedCount, type Message } from "@/lib/messages";
import type { Routing } from "@/lib/routing";

// `from` and `to` are Central days, YYYY-MM-DD, and come only together. Every key is set, to
// undefined when the address's value isn't one: the router lays a route's search over the
// address's own, so a key left out would come through unchecked (review 2 of #239, F5).
type ClientSearch = {
  from?: string | undefined;
  to?: string | undefined;
  source?: string | undefined;
  tab?: LeadsTab | undefined;
  lead?: string | undefined;
};

export const Route = createFileRoute("/_authed/clients/$clientId/")({
  head: () => ({ meta: [{ title: "Leads Dashboard" }] }),
  // A Source is its label, or the phone number of a number with none; a Lead is its caller number.
  // A value the view doesn't know falls back to the default when the view is worked out.
  validateSearch: (search: Record<string, unknown>): ClientSearch => {
    const period = periodOf(text(search["from"]), text(search["to"]));
    const tab = search["tab"];
    return {
      from: period?.from,
      to: period?.to,
      source: text(search["source"]),
      tab: tab === "new" || tab === "follow-ups" ? tab : undefined,
      lead: text(search["lead"]),
    };
  },
  component: ClientView,
});

// The router reads a value that looks like a number as one.
function text(value: unknown): string | undefined {
  if (typeof value === "string" && value) return value;
  if (typeof value === "number") return String(value);
  return undefined;
}

function ClientView() {
  const { session } = Route.useRouteContext();
  const { clientId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const clients = useClients();
  const companies = useCallSlingCompanies();
  const { routing, error } = useRouting();
  const client = clients.data?.find((c) => c.id === clientId);
  const linked = (companies.data ?? []).filter((c) => c.client_id === clientId);
  const all = useMemo(() => routing?.messagesFor(clientId) ?? [], [routing, clientId]);

  const now = useNow();
  const view = useMemo(() => {
    if (!routing) return null;
    const period = search.from && search.to ? { from: search.from, to: search.to } : undefined;
    const work = (source?: string) =>
      clientLeads({ messages: all, sourceOf: routing.sourceOf, now, source, period });
    const everyone = work();
    // A Source with nobody in the period (relabelled since, say) shows everyone.
    return everyone.bySource.some((s) => s.source === search.source)
      ? { leads: work(search.source), source: search.source }
      : { leads: everyone, source: undefined };
  }, [routing, all, search.from, search.to, search.source, now]);

  let body: ReactNode;
  if (clients.error) body = <LoadError message={errorMessage(clients.error)} />;
  else if (!clients.data) body = <p className="text-sm text-zinc-500">Loading…</p>;
  else if (!client) body = <NotAClient />;
  else if (!routing && error) body = <LoadError message={error} />;
  else if (!routing || !view) body = <p className="text-sm text-zinc-500">Loading…</p>;
  else if (all.length === 0)
    body = (
      <div className="flex flex-col items-start gap-6 lg:flex-row">
        <div className="w-full min-w-0 flex-1">
          <NoMessages connected={linked.length > 0} />
        </div>
        <div className="w-full lg:w-80 lg:shrink-0">
          <Panel title="Where this comes from">
            <Channels linked={linked} routing={routing} />
          </Panel>
        </div>
      </div>
    );
  else {
    const chosen = view.leads.leads.find((l) => l.key === search.lead);
    // A choice set back to its default leaves the address.
    const set = (change: { [K in keyof ClientSearch]?: ClientSearch[K] | undefined }) =>
      void navigate({
        search: (prev) => {
          const next = { ...prev, ...change };
          for (const key of Object.keys(next) as (keyof ClientSearch)[])
            if (next[key] === undefined) delete next[key];
          return next as ClientSearch;
        },
      });
    body = (
      <>
        {error && (
          <div className="mb-4">
            <LoadError message={error} stale />
          </div>
        )}
        <ClientLeadsView
          view={view.leads}
          sourceOf={routing.sourceOf}
          source={view.source}
          tab={search.tab}
          open={chosen ?? view.leads.leads[0]}
          openChosen={chosen !== undefined}
          onSource={(source) => set({ source })}
          onTab={(tab) => set({ tab })}
          onOpen={(lead) => set({ lead: lead.key })}
          onClose={() => set({ lead: undefined })}
          onPeriod={(period) => set({ from: period?.from, to: period?.to })}
          emptyNote={<HeldNote messages={all} />}
          footer={<WhereFrom messages={all} linked={linked} routing={routing} />}
        />
      </>
    );
  }

  // The view names CallSling companies, not campaigns: the campaign is only the lookup.
  const names = [...new Set(linked.map((c) => c.company_name))].join(" + ");
  return (
    <AppShell
      session={session}
      view={{ kind: "client", clientId }}
      title={client?.name ?? "Client"}
      subtitle={
        <>
          {`Its Leads, ${view?.leads.period.custom ? view.leads.period.label : `the last ${PERIOD_DAYS} days`}${names ? ` · CallSling: ${names}` : ""}`}
          {client?.flag && <ClientFlag flag={client.flag} />}
        </>
      }
    >
      {body}
    </AppShell>
  );
}

// The time, a minute at a time, so a page left open rolls its 30 days and weeks on (review of #51).
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

// Under a list with nobody in the period: the days this Client's calls and texts run over, linked
// as a range, so a Client whose calls are all older (Oak Point's, from 2025) is found.
function HeldNote({ messages }: { messages: Message[] }) {
  const held = heldPeriod(messages);
  if (!held) return null;
  const n = messages.length;
  return (
    <p>
      The app holds {n} {n === 1 ? "call or text" : "calls and texts"} for it,{" "}
      {held.from === held.to
        ? `on ${dayLabel(held.from)}`
        : `from ${dayLabel(held.from)} to ${dayLabel(held.to)}`}
      .{" "}
      <Link
        from={Route.fullPath}
        to="."
        search={(prev) => ({ ...prev, ...held })}
        className="font-medium text-zinc-700 underline underline-offset-2 hover:text-zinc-900"
      >
        Show {n === 1 ? "it" : "them"}
      </Link>
    </p>
  );
}

// Where the calls and texts come from: how many came in through each feed (#68, #70), and what
// feeds the Client. The webhook's line always shows; an API feed's once it has a call or text.
function WhereFrom({
  messages,
  linked,
  routing,
}: {
  messages: Message[];
  linked: CallSlingCompany[];
  routing: Routing;
}) {
  const counts = feedCounts(messages);
  const shown = FEEDS.filter(
    (feed) => feed === "webhook" || counts[feed].calls + counts[feed].texts > 0,
  );
  return (
    <Panel title="Where this comes from" note="What feeds this Client">
      <ul className="space-y-1 text-sm">
        {shown.map((feed) => (
          <li key={feed}>
            <FeedCountText count={counts[feed]} /> {FEED_SENTENCE[feed]}
          </li>
        ))}
      </ul>
      {shown.length > 1 && (
        <p className="mt-1 text-xs text-zinc-500">
          A call or text that came through more than one is counted in each.
        </p>
      )}
      <div className="mt-4 max-w-xl">
        <Channels linked={linked} routing={routing} />
      </div>
    </Panel>
  );
}

// "3 calls", or "1 call and 2 texts" once there are texts.
function FeedCountText({ count }: { count: FeedCount }) {
  const n = (value: number, one: string) => (
    <>
      <span className="font-medium tabular-nums">{value}</span> {one}
      {value === 1 ? "" : "s"}
    </>
  );
  return (
    <>
      {n(count.calls, "call")}
      {count.texts > 0 && <> and {n(count.texts, "text")}</>}
    </>
  );
}

const FEED_SENTENCE: Record<Feed, string> = {
  webhook: "came in through CallSling's webhook.",
  history: "were read from CallSling's API for the history copy.",
  sync: "were read from CallSling's API by the 15-minute sync.",
  "oak-point-copy":
    "were read from CallSling's API by reports.royalbully.com, in Oak Point's copy.",
};

// What feeds the Client, read-only (#27, story 29): each linked CallSling company with the numbers
// seen in its calls, with their Sources. Links change on the CallSling page only.
function Channels({ linked, routing }: { linked: CallSlingCompany[]; routing: Routing }) {
  return (
    <div>
      {linked.length === 0 ? (
        <p className="rounded-lg bg-zinc-50 px-3 py-4 text-sm text-zinc-600">
          No Channels connected.
        </p>
      ) : (
        <div className="rounded-lg border border-zinc-200 p-3">
          <p className="text-sm font-semibold">CallSling</p>
          {linked.map((company) => {
            const numbers = routing.numbers.filter((n) => n.companyId === company.company_id);
            return (
              <div key={company.company_id} className="mt-3 border-t border-zinc-100 pt-3">
                <p className="text-sm font-medium">{company.company_name}</p>
                {numbers.length === 0 ? (
                  <p className="mt-2 text-xs text-zinc-400">No numbers seen yet.</p>
                ) : (
                  <ul className="mt-2 space-y-1 text-sm">
                    {numbers.map((number) => (
                      <li
                        key={number.trackingNumberId}
                        className="flex flex-wrap justify-between gap-x-3"
                      >
                        <span className="tabular-nums">{number.phoneNumber}</span>
                        <span className={number.source ? "text-zinc-700" : "text-zinc-400"}>
                          {number.source ?? "No Source yet"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
      <Link
        to="/callsling"
        className="mt-3 inline-flex min-h-9 items-center text-sm font-medium text-zinc-700 underline underline-offset-2 hover:text-zinc-900"
      >
        {linked.length === 0 ? "Connect one on the CallSling page" : "Change on the CallSling page"}
      </Link>
    </div>
  );
}

function NoMessages({ connected }: { connected: boolean }) {
  return (
    <div className="mx-auto max-w-xl rounded-xl border border-dashed border-zinc-300 bg-white p-8">
      <h2 className="text-lg font-semibold tracking-tight">No Messages yet</h2>
      <p className="mt-1 text-sm text-zinc-500">
        {connected
          ? "Nothing has come in from its CallSling company yet."
          : "Nothing is connected to this Client yet. A CallSling company is linked to it on the CallSling page."}
      </p>
      <Link
        to="/callsling"
        className="mt-6 inline-flex rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-800"
      >
        Open CallSling
      </Link>
    </div>
  );
}
