// Client Leads: tabs by state, a list, and a detail panel with the conversation (a sheet on a phone).
import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, MessageSquare } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

import { displayName, MissingData, useClient } from "./client";
import { sourceLabel, type Ev, type Person } from "./data";
import { agoLabel, dayLabel, lastEvent, peopleOf, stateOf, STATE_LABEL, timeLabel, whenLabel, type State } from "./metrics";
import { useScope } from "./scope";
import { HELP, PageHeader, Plain } from "./ui";

function useNarrow() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mql = window.matchMedia("(max-width: 1023px)");
    const on = () => setNarrow(mql.matches);
    on();
    mql.addEventListener("change", on);
    return () => mql.removeEventListener("change", on);
  }, []);
  return narrow;
}

const TABS: State[] = ["never", "follow", "reached"];
const TAB_HELP: Record<State, string> = {
  never: "No answered call yet, and the client hasn't called or texted back.",
  follow: "They've been in touch since the client last did.",
  reached: "The client spoke last.",
};

function lastLine(e: Ev) {
  if (e.kind === "text") return `${e.dir === "in" ? "" : "You: "}${e.body}`;
  if (e.dir === "in") return e.answered ? `Answered call, ${Math.round((e.seconds ?? 0) / 60) || 1} min` : "Missed call";
  return e.answered ? "You called, they answered" : "You called, no answer";
}

export function ClientLeads() {
  const client = useClient();
  const { w, source, search, set, label } = useScope();
  const phone = useNarrow();
  const missing = MissingData({ client });

  const all = peopleOf(client.id, w.cur, source).map((p) => ({ p, s: stateOf(p, w.cur.end), last: lastEvent(p, w.cur.end) }));
  const counts = { never: 0, follow: 0, reached: 0 } as Record<State, number>;
  for (const x of all) counts[x.s]++;
  const tab: State = (search.state as State) || (counts.never ? "never" : counts.follow ? "follow" : "reached");
  const list = all.filter((x) => x.s === tab).sort((a, b) => b.last.day - a.last.day || b.last.minute - a.last.minute);
  const picked = all.find((x) => x.p.id === search.person) ?? (phone ? undefined : list[0]);

  return (
    <div>
      <PageHeader title="Leads" description={`${client.name}. ${label}${source ? `, ${sourceLabel(source)} only` : ""}. Each lead is one phone number.`} />
      {missing ?? (
        <>
          <div role="tablist" aria-label="Lead state" className="mb-2 flex gap-1 overflow-x-auto overflow-y-hidden border-b">
            {TABS.map((t) => (
              <button
                key={t}
                role="tab"
                type="button"
                aria-selected={tab === t}
                onClick={() => set({ state: t, person: undefined })}
                className={cn(
                  "-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  tab === t ? "border-foreground font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {t !== "reached" && counts[t] > 0 && (
                  <span className={cn("h-1.5 w-1.5 rounded-full", t === "never" ? "bg-attention" : "bg-watch")} aria-hidden />
                )}
                {STATE_LABEL[t]}
                <span className="tabular-nums text-muted-foreground">{counts[t]}</span>
              </button>
            ))}
          </div>
          <p className={cn(HELP, "mb-5")}>{TAB_HELP[tab]}</p>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
            <div>
              {list.length === 0 ? (
                <Plain title={`No one is in ${STATE_LABEL[tab].toLowerCase()}`}>
                  {tab === "never" ? "Everyone who got in touch in this period has had a conversation." : "Nothing to show for this period."}
                </Plain>
              ) : (
                <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                  {list.map(({ p, last }) => {
                    const on = picked?.p.id === p.id;
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => set({ person: p.id, state: tab })}
                          aria-current={on}
                          className={cn(
                            "flex w-full gap-3 px-4 py-3 text-left outline-none hover:bg-accent/40 focus-visible:bg-accent/40",
                            on && "bg-accent/60 hover:bg-accent/60",
                          )}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-3">
                              <span className="truncate text-sm font-medium">{displayName(p)}</span>
                              <span className="shrink-0 text-xs text-muted-foreground">
                                {last.day === 0 ? timeLabel(last.minute) : last.day === -1 ? "Yesterday" : dayLabel(last.day)}
                              </span>
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                              {p.name ? `${p.phone}, ` : ""}
                              {sourceLabel(p.source)}
                            </span>
                            <span className="mt-1 block truncate text-[0.8125rem] text-foreground/80">{lastLine(last)}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            {!phone && (
              <div>
                {picked ? (
                  <div className="sticky top-28 rounded-xl border bg-card">
                    <Detail p={picked.p} s={picked.s} end={w.cur.end} />
                  </div>
                ) : (
                  <Plain title="Pick someone to see their calls and texts" />
                )}
              </div>
            )}
          </div>
          {/* Phones and narrow screens: the detail opens over the list. */}
          <Sheet open={!!search.person && !!picked && (phone || false)} onOpenChange={(o) => !o && set({ person: undefined })}>
            <SheetContent side="right" aria-describedby={undefined} className="w-full max-w-full overflow-y-auto p-0 sm:max-w-md">
              <SheetTitle className="sr-only">Lead</SheetTitle>
              {picked && <Detail p={picked.p} s={picked.s} end={w.cur.end} />}
            </SheetContent>
          </Sheet>
        </>
      )}
    </div>
  );
}

function Detail({ p, s, end }: { p: Person; s: State; end: number }) {
  const evs = p.events.filter((e) => e.day <= end);
  const first = p.events[0]!;
  let lastDay: number | null = null;
  return (
    <div>
      <div className="border-b p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold">{displayName(p)}</p>
            <p className="text-sm text-muted-foreground">
              {p.name ? `${p.phone}, ` : ""}
              {p.city}
            </p>
          </div>
          <span
            className={cn(
              "shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium",
              s === "never" && "border-attention/50 bg-attention-soft text-attention",
              s === "follow" && "border-watch/40 text-watch",
              s === "reached" && "text-muted-foreground",
            )}
          >
            {STATE_LABEL[s]}
          </span>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Source</dt>
            <dd>{sourceLabel(p.source)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">First got in touch</dt>
            <dd>
              {dayLabel(first.day)} ({agoLabel(first.day)})
            </dd>
          </div>
        </dl>
        <div className="mt-4 flex gap-2">
          <Button size="sm" title="Opens CallSling in the real app">
            <Phone aria-hidden />
            Call in CallSling
          </Button>
          <Button size="sm" variant="outline" title="Opens CallSling in the real app">
            <MessageSquare aria-hidden />
            Text
          </Button>
        </div>
      </div>
      <ol className="space-y-2 p-5" aria-label="Conversation">
        {evs.map((e, i) => {
          const sep = lastDay !== e.day;
          lastDay = e.day;
          return (
            <li key={i}>
              {sep && (
                <p className="py-2 text-center text-xs text-muted-foreground">
                  {e.day === 0 ? "Today" : e.day === -1 ? "Yesterday" : dayLabel(e.day)}
                </p>
              )}
              <Bubble e={e} />
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Bubble({ e }: { e: Ev }) {
  const out = e.dir === "out";
  if (e.kind === "call") {
    const Icon = e.dir === "in" ? (e.answered ? PhoneIncoming : PhoneMissed) : PhoneOutgoing;
    const text =
      e.dir === "in"
        ? e.answered
          ? `Answered call, ${Math.floor((e.seconds ?? 0) / 60)}m ${(e.seconds ?? 0) % 60}s`
          : "Missed call from them"
        : e.answered
          ? `You called, ${Math.floor((e.seconds ?? 0) / 60)}m ${(e.seconds ?? 0) % 60}s`
          : "You called, no answer";
    return (
      <div className={cn("flex", out ? "justify-end" : "justify-start")}>
        <span
          className={cn(
            "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs",
            e.dir === "in" && !e.answered ? "text-foreground" : "text-muted-foreground",
          )}
        >
          <Icon className={cn("h-3.5 w-3.5", e.dir === "in" && !e.answered && "text-attention")} aria-hidden />
          {text}
          <span className="text-muted-foreground">{timeLabel(e.minute)}</span>
        </span>
      </div>
    );
  }
  return (
    <div className={cn("flex", out ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[80%] rounded-2xl px-3.5 py-2 text-sm",
          out ? "rounded-br-md bg-signal-soft text-foreground" : "rounded-bl-md bg-muted text-foreground",
        )}
      >
        <p>{e.body}</p>
        <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">{timeLabel(e.minute)}</p>
      </div>
    </div>
  );
}

export { whenLabel };
