// Clients directory, Unlinked companies, and the Activity and Settings stubs.
import { Link } from "@tanstack/react-router";
import { Check, MessageSquare, PhoneIncoming, PhoneMissed, PhoneOutgoing, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

import { displayName, MissingData, useClient } from "./client";
import { CLIENTS, PEOPLE, UNLINKED } from "./data";
import { allHealth, dayLabel, peopleOf, timeLabel, agoLabel } from "./metrics";
import { keep, useScope } from "./scope";
import { ClientMark, HELP, PageHeader, Plain, TierBadge } from "./ui";

export function ClientsDirectory() {
  const { w, source } = useScope();
  const health = allHealth(w, source).sort((a, b) => a.client.name.localeCompare(b.client.name));
  return (
    <div className="max-w-4xl">
      <PageHeader title="Clients" description={`${CLIENTS.length} clients. Each one gets its leads from the CallSling company linked to it.`} />
      <ul className="divide-y rounded-xl border bg-card">
        {health.map((h) => (
          <li key={h.client.id}>
            <Link
              to="/clients/$client"
              params={{ client: h.client.id }}
              search={keep as any}
              className="flex items-center gap-3 px-5 py-3.5 outline-none hover:bg-accent/40 focus-visible:bg-accent/40"
            >
              <ClientMark name={h.client.name} size="md" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{h.client.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {h.client.trade}. {h.client.company ? `CallSling: ${h.client.company}` : "No CallSling company linked yet"}
                </span>
              </span>
              <TierBadge tier={h.tier} className="hidden sm:inline-flex" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Unlinked() {
  const { w, label } = useScope();
  const [linked, setLinked] = useState<Record<string, string>>({});
  const [choice, setChoice] = useState<Record<string, string>>(() =>
    Object.fromEntries(UNLINKED.filter((c) => c.suggested).map((c) => [c.id, c.suggested!])),
  );
  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Unlinked CallSling companies"
        description="Their leads belong to no client until you link them. Linking brings in every call and text the company already has."
      />
      <ul className="space-y-3">
        {UNLINKED.map((co) => {
          const owner = `co:${co.id}`;
          const all = PEOPLE.filter((p) => p.owner === owner);
          const inPeriod = peopleOf(owner, w.cur).length;
          const lastDay = Math.max(...all.flatMap((p) => p.events.map((e) => e.day)));
          const to = linked[co.id];
          const toClient = CLIENTS.find((c) => c.id === to);
          return (
            <li key={co.id} className={cn("rounded-xl border bg-card p-5", to && "opacity-80")}>
              <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{co.name}</p>
                  <p className={cn(HELP, "mt-0.5")}>
                    {inPeriod > 0 ? `${inPeriod} people in ${label.toLowerCase()}` : `No leads in ${label.toLowerCase()}`}, {all.length} in all.
                    {all.length > 0 && ` Last contact ${agoLabel(lastDay)}.`}
                  </p>
                  {co.suggested && !to && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Name looks like {CLIENTS.find((c) => c.id === co.suggested)?.name}
                    </p>
                  )}
                </div>
                {toClient ? (
                  <div className="flex items-center gap-3 text-sm">
                    <span className="inline-flex items-center gap-1.5">
                      <Check className="h-4 w-4 text-signal" aria-hidden />
                      Linked to {toClient.name}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setLinked(({ [co.id]: _, ...rest }) => rest)}
                    >
                      <Undo2 aria-hidden />
                      Undo
                    </Button>
                  </div>
                ) : (
                  <div className="flex w-full items-center gap-2 sm:w-auto">
                    <Select value={choice[co.id] ?? ""} onValueChange={(v) => setChoice({ ...choice, [co.id]: v })}>
                      <SelectTrigger className="h-9 w-full bg-background sm:w-60" aria-label={`Client for ${co.name}`}>
                        <SelectValue placeholder="Pick a client" />
                      </SelectTrigger>
                      <SelectContent>
                        {[...CLIENTS].sort((a, b) => a.name.localeCompare(b.name)).map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name}
                            {c.company ? "" : " (not linked)"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      className="h-9"
                      disabled={!choice[co.id]}
                      onClick={() => {
                        setLinked({ ...linked, [co.id]: choice[co.id]! });
                        toast.success(`Linked to ${CLIENTS.find((c) => c.id === choice[co.id])?.name}`);
                      }}
                    >
                      Link to client
                    </Button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <p className={cn(HELP, "mt-6")}>Prototype: linking here only changes this page, and resets on reload.</p>
    </div>
  );
}

export function ClientActivity() {
  const client = useClient();
  const { w, source, label } = useScope();
  const missing = MissingData({ client });
  const evs = peopleOf(client.id, w.cur, source)
    .flatMap((p) => p.events.filter((e) => e.day >= w.cur.start && e.day <= w.cur.end).map((e) => ({ p, e })))
    .sort((a, b) => b.e.day - a.e.day || b.e.minute - a.e.minute)
    .slice(0, 60);
  let lastDay: number | null = null;
  return (
    <div className="max-w-3xl">
      <PageHeader title="Activity" description={`Every call and text for ${client.name}, newest first. ${label}.`} />
      {missing ?? (
        <ol className="space-y-1">
          {evs.map(({ p, e }, i) => {
            const sep = e.day !== lastDay;
            lastDay = e.day;
            const Icon = e.kind === "text" ? MessageSquare : e.dir === "out" ? PhoneOutgoing : e.answered ? PhoneIncoming : PhoneMissed;
            const what =
              e.kind === "text"
                ? e.dir === "in" ? `Text from ${displayName(p)}` : `Text to ${displayName(p)}`
                : e.dir === "in" ? (e.answered ? `Answered call from ${displayName(p)}` : `Missed call from ${displayName(p)}`) : `Call to ${displayName(p)}`;
            return (
              <li key={i}>
                {sep && <p className="pb-2 pt-5 text-xs font-medium text-muted-foreground first:pt-0">{e.day === 0 ? "Today" : dayLabel(e.day)}</p>}
                <div className="flex items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-accent/30">
                  <Icon className={cn("h-4 w-4 shrink-0 text-muted-foreground", e.kind === "call" && e.dir === "in" && !e.answered && "text-attention")} aria-hidden />
                  <span className="min-w-0 flex-1 truncate">
                    {what}
                    {e.body && <span className="text-muted-foreground"> &ldquo;{e.body}&rdquo;</span>}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{timeLabel(e.minute)}</span>
                </div>
              </li>
            );
          })}
          {evs.length === 0 && <Plain title="No calls or texts in this period" />}
        </ol>
      )}
    </div>
  );
}

export function SettingsStub() {
  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" description="Team, tracking number labels and CallSling connection." />
      <Plain title="Not part of this prototype">Settings will hold the team, tracking number labels and the CallSling connection.</Plain>
    </div>
  );
}
