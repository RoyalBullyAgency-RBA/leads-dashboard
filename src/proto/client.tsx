// Client Overview: headline numbers, one trend, by source (click filters), and who to call back.
import { Link, useParams } from "@tanstack/react-router";
import { ChevronRight, CircleDashed, CircleSlash, Link2Off, PhoneMissed, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { bucketsOf, SourceBars, TrendChart } from "./charts";
import { CLIENTS, LINKED_SINCE, PEOPLE, sourceLabel, type Client, type Person } from "./data";
import { agoLabel, bySource, countsOf, lastEvent, peopleOf, stateOf, STATE_LABEL, timeLabel } from "./metrics";
import { keep, useScope } from "./scope";
import { Delta, HELP, PageHeader, Plain, SectionTitle, StatTile } from "./ui";

export function useClient(): Client {
  const { client } = useParams({ strict: false }) as { client: string };
  return CLIENTS.find((c) => c.id === client) ?? CLIENTS[0]!;
}

export function displayName(p: Person) {
  return p.name ?? p.phone;
}

/** Plain statements for a client with no link, no data, or nothing in the period. Null when there's data. */
export function MissingData({ client }: { client: Client }) {
  const { w, label, set, period } = useScope();
  if (!client.company)
    return (
      <Plain
        icon={Link2Off}
        title="No CallSling company linked yet"
        action={
          <Button asChild size="sm" variant="outline">
            <Link to="/unlinked" search={keep as any}>
              Link a company
            </Link>
          </Button>
        }
      >
        Calls and texts arrive once a CallSling company is linked to {client.name}. There&apos;s an unlinked company that looks
        like theirs.
      </Plain>
    );
  if (!PEOPLE.some((p) => p.owner === client.id))
    return (
      <Plain icon={CircleDashed} title="No calls or texts have come in yet">
        {client.company} was linked on {LINKED_SINCE[client.id] ?? "a recent day"}. Check its tracking numbers point at
        CallSling if this stays empty.
      </Plain>
    );
  if (countsOf(client.id, w.cur).people === 0)
    return (
      <Plain
        icon={CircleSlash}
        title={`No leads in this period (${label.toLowerCase()})`}
        action={
          period !== "90" && (
            <Button size="sm" variant="outline" onClick={() => set({ period: 90, from: undefined, to: undefined })}>
              Show last 90 days
            </Button>
          )
        }
      >
        {countsOf(client.id, w.prev).people > 0
          ? `${countsOf(client.id, w.prev).people} people got in touch in the ${w.days} days before.`
          : "Nobody got in touch in the period before either."}
      </Plain>
    );
  return null;
}

export function ClientOverview() {
  const client = useClient();
  const { w, compare, source, set, label } = useScope();
  const missing = MissingData({ client });

  const cur = countsOf(client.id, w.cur, source);
  const prev = countsOf(client.id, w.prev, source);
  // Each person counts once, on their first day of contact within the period.
  const firstIn = (range: { start: number; end: number }) =>
    peopleOf(client.id, range, source).map((p) => p.events.find((e) => e.day >= range.start && e.day <= range.end)!.day);
  const curDays = firstIn(w.cur);
  const prevDays = firstIn(w.prev);
  const { unit, buckets } = bucketsOf(w, (r) =>
    (r.start >= w.cur.start ? curDays : prevDays).filter((d) => d >= r.start && d <= r.end).length,
  );
  const callBack = peopleOf(client.id, w.cur, source)
    .map((p) => ({ p, s: stateOf(p, w.cur.end), last: lastEvent(p, w.cur.end) }))
    .filter((x) => x.s !== "reached")
    .sort((a, b) => (a.s === b.s ? b.last.day - a.last.day || b.last.minute - a.last.minute : a.s === "never" ? -1 : 1));

  return (
    <div>
      <PageHeader
        title={client.name}
        description={`${client.trade}. ${label}${compare ? `, compared with the ${w.days} days before` : ""}.`}
      />
      {missing ?? (
        <>
          {source && (
            <div className="mb-6 flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">Showing</span>
              <span className="inline-flex items-center gap-1 rounded-full border border-signal/50 bg-signal-soft py-0.5 pl-3 pr-1">
                {sourceLabel(source)} only
                <button type="button" aria-label="Show all sources" className="rounded-full p-1 hover:bg-accent" onClick={() => set({ source: undefined })}>
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              </span>
            </div>
          )}
          {cur.people === 0 ? (
            <Plain icon={CircleSlash} title={`No leads from ${source ? sourceLabel(source) : "any source"} in this period`} />
          ) : (
            <>
              <section aria-label="Headline numbers" className="grid grid-cols-2 gap-x-6 gap-y-8 border-b pb-10 lg:grid-cols-4">
                <StatTile label="People" value={cur.people} delta={compare && <Delta cur={cur.people} prev={prev.people} kind="volume" days={w.days} />} />
                <StatTile label="New" value={cur.new} delta={compare && <Delta cur={cur.new} prev={prev.new} kind="volume" days={w.days} />} />
                <StatTile
                  label="Never reached"
                  value={cur.never}
                  tone={cur.never ? "attention" : undefined}
                  delta={compare && <Delta cur={cur.never} prev={prev.never} kind="problem" days={w.days} />}
                />
                <StatTile
                  label="Needs follow-up"
                  value={cur.follow}
                  tone={cur.follow >= 3 ? "watch" : undefined}
                  delta={compare && <Delta cur={cur.follow} prev={prev.follow} kind="problem" days={w.days} />}
                />
              </section>

              <div className="mt-10 grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem]">
                <section aria-label="Who to call back" className="lg:order-2">
                  <SectionTitle
                    count={callBack.length}
                    aside={
                      <Link to="/clients/$client/leads" params={{ client: client.id }} search={keep as any} className="text-xs text-muted-foreground hover:text-foreground hover:underline">
                        All leads
                      </Link>
                    }
                  >
                    Who to call back
                  </SectionTitle>
                  {callBack.length === 0 ? (
                    <p className={HELP}>Nobody is waiting. Everyone who got in touch has heard back last.</p>
                  ) : (
                    <ul className="divide-y rounded-xl border bg-card">
                      {callBack.slice(0, 6).map(({ p, s, last }) => (
                        <li key={p.id}>
                          <Link
                            to="/clients/$client/leads"
                            params={{ client: client.id }}
                            search={(prev: any) => ({ ...keep(prev), state: s, person: p.id })}
                            className="flex items-center gap-3 px-4 py-3 outline-none hover:bg-accent/40 focus-visible:bg-accent/40"
                          >
                            <span className={cn("h-2 w-2 shrink-0 rounded-full", s === "never" ? "bg-attention" : "bg-watch")} aria-hidden />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium">{displayName(p)}</span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {STATE_LABEL[s]}, {last.kind === "call" ? (last.answered ? "call" : "missed call") : "text"} {agoLabel(last.day)}
                                {last.day === 0 && ` at ${timeLabel(last.minute)}`}
                              </span>
                            </span>
                            <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
                          </Link>
                        </li>
                      ))}
                      {callBack.length > 6 && (
                        <li>
                          <Link
                            to="/clients/$client/leads"
                            params={{ client: client.id }}
                            search={(prev: any) => ({ ...keep(prev), state: "never" })}
                            className="block px-4 py-2.5 text-xs text-muted-foreground hover:text-foreground"
                          >
                            {callBack.length - 6} more
                          </Link>
                        </li>
                      )}
                    </ul>
                  )}
                </section>

                <div className="min-w-0 space-y-12 lg:order-1">
                  <section aria-label="Trend">
                    <SectionTitle>People getting in touch</SectionTitle>
                    <TrendChart buckets={buckets} unit={unit} compare={compare} days={w.days} />
                  </section>
                  <section aria-label="By source">
                    <SectionTitle aside={<span className="text-xs text-muted-foreground">Click one to filter the page</span>}>By source</SectionTitle>
                    <SourceBars
                      counts={bySource(client.id, w.cur)}
                      prev={bySource(client.id, w.prev)}
                      compare={compare}
                      selected={source}
                      onPick={(id) => set({ source: id })}
                    />
                  </section>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

export { PhoneMissed };
