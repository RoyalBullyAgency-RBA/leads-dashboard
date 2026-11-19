// The frame of a Client's pages (#174): Leads, Activity and its CallSling page share the shell, the
// loading and error states, the empty state, and the Leads worked out from its Messages. Which
// Messages are its comes from the CallSling links (#27, "Routing"); Messages no link claims wait in
// Unassigned instead. A Client with nothing yet says so, with how to connect it, as before (story
// 9), so an old link doesn't look broken.
import { Link } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AppShell, type ClientPage as Page } from "@/components/app-shell";
import { ClientFlag } from "@/components/client-flag";
import { Panel } from "@/components/client-leads";
import { LoadError } from "@/components/message-list";
import { NotAClient } from "@/components/not-a-client";
import { errorMessage, useCallSlingCompanies, useClients, useRouting } from "@/hooks/use-routing";
import type { CallSlingCompany, Client } from "@/lib/clients";
import { clientLeads, type ClientLeads, type Period } from "@/lib/leads";
import { FEEDS, feedCounts, type Feed, type FeedCount, type Message } from "@/lib/messages";
import type { Routing } from "@/lib/routing";

export type ClientData = {
  client: Client;
  // The CallSling companies linked to it.
  linked: CallSlingCompany[];
  routing: Routing;
  // Every Message the app holds for it, newest first.
  messages: Message[];
  // Its Leads, narrowed to `source` if one is picked.
  view: ClientLeads;
  // The picked Source, or undefined when none is, or the one in the address is unknown to the page:
  // a Lead's for Leads, any Message's for Activity.
  source: string | undefined;
};

export function ClientPage({
  session,
  clientId,
  page,
  source,
  period,
  subtitle,
  children,
}: {
  session: Session;
  clientId: string;
  page: Page;
  // The Source in the address; one with nobody in the period (relabelled since, say) shows
  // everyone.
  source: string | undefined;
  // A range of days from the address (review 1 of #239), or undefined for the last 30 days.
  period?: Period | undefined;
  subtitle: string;
  children: (data: ClientData) => ReactNode;
}) {
  const clients = useClients();
  const companies = useCallSlingCompanies();
  const { routing, error } = useRouting();
  const client = clients.data?.find((c) => c.id === clientId);
  const linked = useMemo(
    () => (companies.data ?? []).filter((c) => c.client_id === clientId),
    [companies.data, clientId],
  );
  const messages = useMemo(() => routing?.messagesFor(clientId) ?? [], [routing, clientId]);

  const now = useNow();
  const worked = useMemo(() => {
    if (!routing) return null;
    const work = (source?: string) =>
      clientLeads({
        messages,
        sourceOf: routing.sourceOf,
        isOurs: routing.isOurs,
        now,
        source,
        period,
      });
    const everyone = work();
    // Leads filters people by their latest Message's Source, Activity each Message by its own, so
    // each page knows the Sources it can filter by (review 1 of #181).
    const known =
      page === "activity"
        ? everyone.activitySources.some((s) => s.source === source)
        : everyone.bySource.some((s) => s.source === source);
    return known ? { view: work(source), source } : { view: everyone, source: undefined };
  }, [routing, messages, source, period, now, page]);

  let body: ReactNode;
  if (clients.error) body = <LoadError message={errorMessage(clients.error)} />;
  else if (!clients.data) body = <p className="text-sm text-zinc-500">Loading…</p>;
  else if (!client) body = <NotAClient />;
  else if (!routing && error) body = <LoadError message={error} />;
  else if (!routing || !worked) body = <p className="text-sm text-zinc-500">Loading…</p>;
  else if (messages.length === 0)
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
  else
    body = (
      <>
        {error && (
          <div className="mb-4">
            <LoadError message={error} stale />
          </div>
        )}
        {children({ client, linked, routing, messages, ...worked })}
      </>
    );

  // The view names CallSling companies, not campaigns: the campaign is only the lookup.
  const names = [...new Set(linked.map((c) => c.company_name))].join(" + ");
  return (
    <AppShell
      session={session}
      view={{ kind: "client", clientId, page }}
      title={client?.name ?? "Client"}
      subtitle={
        <>
          {`${subtitle}${names ? ` · CallSling: ${names}` : ""}`}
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

// Where the calls and texts come from: how many came in through each feed (#68, #70), and what
// feeds the Client. The webhook's line always shows; an API feed's once it has a call or text. On
// the Client's CallSling page since #174 (story 17), so Leads is about people.
export function WhereFrom({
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
