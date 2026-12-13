// Agency Overview, three directions on the same data. A: triage list. B: scorecard table.
// C: summary plus cards. A fixed switcher at the bottom right picks one (?dir=a|b|c).
import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

import { sourceLabel } from "./data";
import { allHealth, countsOf, needsAttention, TIER_LABEL, type Health, type Tier } from "./metrics";
import { keep, useScope } from "./scope";
import { ClientMark, Delta, HELP, PageHeader, SectionTitle, Sparkline, StatTile, TierBadge, TierIcon } from "./ui";

export function AgencyOverview() {
  const { search, set } = useScope();
  const dir = (search.dir as string) || "a";
  return (
    <>
      {dir === "b" ? <Scorecard /> : dir === "c" ? <SummaryCards /> : <Triage />}
      <DirectionSwitcher dir={dir} onPick={(d) => set({ dir: d === "a" ? undefined : d })} />
    </>
  );
}

function DirectionSwitcher({ dir, onPick }: { dir: string; onPick: (d: string) => void }) {
  const opts = [
    { id: "a", name: "Triage list" },
    { id: "b", name: "Scorecard table" },
    { id: "c", name: "Summary and cards" },
  ];
  return (
    <div
      role="radiogroup"
      aria-label="Prototype direction"
      className="fixed bottom-4 right-4 z-50 flex items-center gap-1 rounded-full border bg-popover/95 p-1 shadow-xl backdrop-blur"
    >
      <span className="hidden pl-3 pr-1 text-xs text-muted-foreground sm:inline">Direction</span>
      {opts.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={dir === o.id}
          title={o.name}
          onClick={() => onPick(o.id)}
          className={cn(
            "h-8 min-w-8 rounded-full px-3 text-xs font-semibold uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring",
            dir === o.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground",
          )}
        >
          {o.id}
          {dir === o.id && <span className="ml-1.5 hidden font-medium normal-case md:inline">{o.name}</span>}
        </button>
      ))}
    </div>
  );
}

function useHealth() {
  const scope = useScope();
  const all = allHealth(scope.w, scope.source);
  return { ...scope, all, attention: all.filter(needsAttention), fine: all.filter((h) => !needsAttention(h)) };
}

function scopeLine(label: string, compare: boolean, days: number, source?: string) {
  return `${label}${compare ? `, compared with the ${days} days before` : ""}${source ? `. ${sourceLabel(source)} only` : ""}.`;
}

/** Where a client's row goes: the leads to call back, or setup, or its overview. */
function ClientLink({ h, children, className }: { h: Health; children: ReactNode; className?: string }) {
  if (h.tier === "no-link")
    return (
      <Link to="/unlinked" search={keep as any} className={className}>
        {children}
      </Link>
    );
  return (
    <Link to="/clients/$client" params={{ client: h.client.id }} search={keep as any} className={className}>
      {children}
    </Link>
  );
}

// ------------------------------------------------------------------ A: triage list
function Triage() {
  const { attention, fine, label, compare, w, source } = useHealth();
  const urgent = attention.filter((h) => h.tier === "never" || h.tier === "follow" || h.tier === "drop" || h.tier === "no-leads");
  const setup = attention.filter((h) => h.tier === "no-data" || h.tier === "no-link");
  return (
    <div className="max-w-4xl">
      <PageHeader
        title={urgent.length ? `${urgent.length} clients need you` : "No client needs you right now"}
        description={scopeLine(label, compare, w.days, source) + " Most urgent first."}
      />
      <section aria-label="Needs attention">
        <ol className="divide-y overflow-hidden rounded-xl border bg-card">
          {urgent.map((h) => (
            <li key={h.client.id}>
              <ClientLink h={h} className="group flex items-center gap-4 px-4 py-4 outline-none hover:bg-accent/40 focus-visible:bg-accent/40 sm:px-5">
                <span className={cn("h-10 w-1 shrink-0 rounded-full", h.tier === "never" ? "bg-attention" : "bg-watch/80")} aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <p className="text-[0.9375rem] font-semibold">{h.client.name}</p>
                    <TierBadge tier={h.tier} />
                  </div>
                  <p className="mt-1 text-sm text-foreground/90">{h.headline}</p>
                  {h.reasons.length > 1 && <p className={cn(HELP, "mt-0.5")}>Also: {h.reasons.slice(1).join("; ").replace(/^./, (c) => c.toLowerCase())}</p>}
                </div>
                <div className="hidden flex-col items-end gap-1 sm:flex">
                  <Sparkline values={h.spark} compare={compare} />
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {h.cur.people === 0 ? "No leads" : `${h.cur.people} people`}{h.cur.people > 0 && compare && h.change !== null && `, ${h.change > 0 ? "+" : ""}${h.change}%`}
                  </span>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden />
              </ClientLink>
            </li>
          ))}
        </ol>
      </section>

      {setup.length > 0 && (
        <section className="mt-10" aria-label="Not set up yet">
          <SectionTitle count={setup.length}>Not sending leads yet</SectionTitle>
          <ul className="divide-y rounded-xl border">
            {setup.map((h) => (
              <li key={h.client.id}>
                <ClientLink h={h} className="flex items-center gap-3 px-5 py-3 outline-none hover:bg-accent/40 focus-visible:bg-accent/40">
                  <TierIcon tier={h.tier} />
                  <span className="text-sm font-medium">{h.client.name}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{h.headline}</span>
                  <span className="text-xs text-muted-foreground">{h.tier === "no-link" ? "Link a company" : "Open"}</span>
                </ClientLink>
              </li>
            ))}
          </ul>
        </section>
      )}

      <FineList fine={fine} compare={compare} />
    </div>
  );
}

function FineList({ fine, compare }: { fine: Health[]; compare: boolean }) {
  const [open, setOpen] = useState(false);
  if (fine.length === 0) return null;
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="mt-10">
      <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-md py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", !open && "-rotate-90")} aria-hidden />
        <span className="text-base font-semibold">Doing fine</span>
        <span className="text-muted-foreground">{fine.length}</span>
        {!open && <span className="ml-2 truncate text-sm text-muted-foreground">{fine.map((h) => h.client.name).join(", ")}</span>}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mt-3 divide-y rounded-xl border">
          {fine.map((h) => (
            <li key={h.client.id}>
              <ClientLink h={h} className="flex items-center gap-4 px-5 py-3 outline-none hover:bg-accent/40 focus-visible:bg-accent/40">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{h.client.name}</span>
                <span className="hidden text-sm text-muted-foreground sm:inline">
                  {h.cur.follow > 0 ? `${h.cur.follow} follow-up${h.cur.follow > 1 ? "s" : ""} waiting` : "No one waiting"}
                </span>
                <Sparkline values={h.spark} compare={compare} width={72} height={22} />
                <span className="w-20 text-right text-xs tabular-nums text-muted-foreground">{h.cur.people} people</span>
              </ClientLink>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

// ------------------------------------------------------------------ B: scorecard table
type SortKey = "rank" | "name" | "people" | "change" | "never" | "follow" | "new";
const CHIPS: { id: string; label: string; match: (h: Health) => boolean }[] = [
  { id: "all", label: "All", match: () => true },
  { id: "attention", label: "Needs attention", match: needsAttention },
  { id: "never", label: "Never reached", match: (h) => h.cur.never > 0 },
  { id: "follow", label: "Follow-ups", match: (h) => h.cur.follow >= 3 },
  { id: "drop", label: "Leads down", match: (h) => h.tier === "drop" || h.tier === "no-leads" },
  { id: "setup", label: "Not set up", match: (h) => h.tier === "no-link" || h.tier === "no-data" },
];

function Scorecard() {
  const { all, label, compare, w, source } = useHealth();
  const [chip, setChip] = useState("all");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "rank", desc: false });
  const match = CHIPS.find((c) => c.id === chip)!.match;
  const val = (h: Health, k: SortKey): number | string => {
    const nodata = h.tier === "no-link" || h.tier === "no-data";
    switch (k) {
      case "rank": return h.rank;
      case "name": return h.client.name;
      case "people": return nodata ? -1 : h.cur.people;
      case "change": return h.change ?? -999;
      case "never": return nodata ? -1 : h.cur.never;
      case "follow": return nodata ? -1 : h.cur.follow;
      case "new": return nodata ? -1 : h.cur.new;
    }
  };
  const rows = all.filter(match).sort((a, b) => {
    const x = val(a, sort.key), y = val(b, sort.key);
    const c = typeof x === "string" ? x.localeCompare(y as string) : (x as number) - (y as number);
    return sort.desc ? -c : c;
  });
  const th = (k: SortKey, text: string, right = true) => (
    <th scope="col" className={cn("whitespace-nowrap px-3 py-2.5 font-medium", right ? "text-right" : "text-left")} aria-sort={sort.key === k ? (sort.desc ? "descending" : "ascending") : "none"}>
      <button
        type="button"
        className={cn("inline-flex items-center gap-1 rounded outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring", sort.key === k && "text-foreground")}
        onClick={() => setSort((s) => ({ key: k, desc: s.key === k ? !s.desc : k !== "name" && k !== "rank" }))}
      >
        {text}
        {sort.key === k && (sort.desc ? <ArrowDown className="h-3 w-3" aria-hidden /> : <ArrowUp className="h-3 w-3" aria-hidden />)}
      </button>
    </th>
  );
  return (
    <div>
      <PageHeader title="All clients" description={scopeLine(label, compare, w.days, source) + " Sorted by what needs you most."} />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Show">
        {CHIPS.map((c) => {
          const n = all.filter(c.match).length;
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={chip === c.id}
              onClick={() => setChip(c.id)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
                chip === c.id ? "border-transparent bg-primary text-primary-foreground" : "text-muted-foreground hover:border-ring hover:text-foreground",
              )}
            >
              {c.label}
              <span className={cn("tabular-nums", chip === c.id ? "opacity-70" : "text-muted-foreground")}>{n}</span>
            </button>
          );
        })}
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[52rem] text-sm">
          <thead className="border-b text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="sticky left-0 bg-card px-4 py-2.5 text-left font-medium">
                <button type="button" className={cn("inline-flex items-center gap-1 hover:text-foreground", sort.key === "name" && "text-foreground")} onClick={() => setSort((s) => ({ key: "name", desc: s.key === "name" ? !s.desc : false }))}>
                  Client {sort.key === "name" && (sort.desc ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
                </button>
              </th>
              {th("rank", "Status", false)}
              {th("people", "People")}
              {compare && th("change", "Change")}
              {th("new", "New")}
              {th("never", "Never reached")}
              {th("follow", "Follow-ups")}
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Trend</th>
            </tr>
          </thead>
          <tbody className="divide-y tabular-nums">
            {rows.map((h) => {
              const nodata = h.tier === "no-link" || h.tier === "no-data";
              return (
                <tr key={h.client.id} className="group hover:bg-accent/30">
                  <td className="sticky left-0 bg-card px-4 py-3 group-hover:bg-accent/30">
                    <ClientLink h={h} className="flex items-center gap-2.5 font-medium outline-none hover:underline focus-visible:underline">
                      <ClientMark name={h.client.name} />
                      <span className="whitespace-nowrap">{h.client.name}</span>
                    </ClientLink>
                  </td>
                  <td className="px-3 py-3"><TierBadge tier={h.tier} /></td>
                  {nodata ? (
                    <td colSpan={compare ? 6 : 5} className="px-3 py-3 text-right text-muted-foreground">{h.headline}</td>
                  ) : h.tier === "no-leads" ? (
                    <>
                      <td colSpan={compare ? 5 : 4} className="px-3 py-3 text-right text-muted-foreground">{h.headline}</td>
                      <td className="px-4 py-3 text-right"><Sparkline values={h.spark} compare={compare} width={80} height={22} /></td>
                    </>
                  ) : (
                    <>
                      <td className="px-3 py-3 text-right font-medium">{h.cur.people}</td>
                      {compare && (
                        <td className="px-3 py-3 text-right"><Delta cur={h.cur.people} prev={h.prev.people} kind="volume" days={w.days} short /></td>
                      )}
                      <td className="px-3 py-3 text-right text-muted-foreground">{h.cur.new}</td>
                      <td className={cn("px-3 py-3 text-right", h.cur.never > 0 ? "font-semibold text-attention" : "text-muted-foreground")}>
                        {h.cur.never > 0 ? (
                          <Link to="/clients/$client/leads" params={{ client: h.client.id }} search={(p: any) => ({ ...keep(p), state: "never" })} className="hover:underline">
                            {h.cur.never}
                          </Link>
                        ) : "None"}
                      </td>
                      <td className={cn("px-3 py-3 text-right", h.cur.follow >= 3 ? "font-semibold text-watch" : "text-muted-foreground")}>
                        {h.cur.follow > 0 ? (
                          <Link to="/clients/$client/leads" params={{ client: h.client.id }} search={(p: any) => ({ ...keep(p), state: "follow" })} className="hover:underline">
                            {h.cur.follow}
                          </Link>
                        ) : "None"}
                      </td>
                      <td className="px-4 py-3 text-right"><Sparkline values={h.spark} compare={compare} width={80} height={22} /></td>
                    </>
                  )}
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">No clients match this filter.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ C: summary plus cards
const GROUPS: { id: string; title: string; tiers: Tier[]; note: string }[] = [
  { id: "call", title: "Call these back", tiers: ["never"], note: "People who have never had two-way contact" },
  { id: "follow", title: "Follow-ups waiting", tiers: ["follow"], note: "The person sent the last message" },
  { id: "watch", title: "Fewer leads", tiers: ["drop", "no-leads"], note: "Lead volume fell sharply or stopped" },
  { id: "setup", title: "Not sending leads yet", tiers: ["no-data", "no-link"], note: "" },
  { id: "fine", title: "Doing fine", tiers: ["fine"], note: "" },
];

function SummaryCards() {
  const { all, label, compare, w, source } = useHealth();
  const cur = countsOf(null, w.cur, source);
  const prev = countsOf(null, w.prev, source);
  const withData = all.filter((h) => h.tier !== "no-link" && h.tier !== "no-data").length;
  return (
    <div>
      <PageHeader title="Agency overview" description={scopeLine(label, compare, w.days, source)} />
      <section aria-label="Totals" className="grid grid-cols-2 gap-x-6 gap-y-8 rounded-xl border bg-card px-5 py-6 sm:px-8 lg:grid-cols-4">
        <StatTile label="People" value={cur.people} delta={compare && <Delta cur={cur.people} prev={prev.people} kind="volume" days={w.days} />} hint={`Across ${withData} clients with data`} />
        <StatTile label="New" value={cur.new} delta={compare && <Delta cur={cur.new} prev={prev.new} kind="volume" days={w.days} />} hint="First contact in this period" />
        <StatTile label="Never reached" value={cur.never} tone={cur.never ? "attention" : undefined} delta={compare && <Delta cur={cur.never} prev={prev.never} kind="problem" days={w.days} />} hint={cur.neverRecent ? `${cur.neverRecent} in the last 7 days` : undefined} />
        <StatTile label="Needs follow-up" value={cur.follow} delta={compare && <Delta cur={cur.follow} prev={prev.follow} kind="problem" days={w.days} />} />
      </section>
      <div className="mt-12 space-y-12">
        {GROUPS.map((g) => {
          const hs = all.filter((h) => g.tiers.includes(h.tier));
          if (hs.length === 0) return null;
          const quiet = g.id === "fine" || g.id === "setup";
          return (
            <section key={g.id} aria-label={g.title}>
              <SectionTitle count={hs.length} aside={g.note && <span className="hidden text-xs text-muted-foreground sm:inline">{g.note}</span>}>
                {g.title}
              </SectionTitle>
              <div className={cn("grid gap-3 sm:grid-cols-2 xl:grid-cols-3", quiet && "xl:grid-cols-4")}>
                {hs.map((h) => (quiet ? <QuietCard key={h.client.id} h={h} /> : <ClientCard key={h.client.id} h={h} compare={compare} days={w.days} />))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function ClientCard({ h, compare, days }: { h: Health; compare: boolean; days: number }) {
  const big =
    h.tier === "never" ? { n: h.cur.never, l: h.cur.never === 1 ? "never reached" : "never reached", tone: "text-attention" }
    : h.tier === "follow" ? { n: h.cur.follow, l: "waiting on a follow-up", tone: "text-watch" }
    : h.tier === "drop" ? { n: `${h.change}%`, l: `leads from the previous ${days} days`, tone: "text-watch" }
    : null;
  return (
    <ClientLink h={h} className="flex flex-col rounded-xl border bg-card p-5 outline-none transition-colors hover:border-ring focus-visible:ring-2 focus-visible:ring-ring">
      <div className="flex items-center gap-2.5">
        <ClientMark name={h.client.name} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{h.client.name}</p>
          <p className="truncate text-xs text-muted-foreground">{h.client.trade}</p>
        </div>
      </div>
      {big ? (
        <p className="mt-5 flex items-baseline gap-2">
          <span className={cn("text-3xl font-semibold tracking-tight", big.tone)}>{big.n}</span>
          <span className="text-sm text-muted-foreground">{big.l}</span>
        </p>
      ) : (
        <p className="mt-5 text-sm">{h.headline}</p>
      )}
      {h.tier === "never" && h.cur.neverRecent > 0 && <p className="mt-0.5 text-xs text-muted-foreground">{h.cur.neverRecent} in the last 7 days</p>}
      <div className="mt-auto flex items-end justify-between gap-3 pt-5">
        <span className="text-xs tabular-nums text-muted-foreground">
          {h.cur.people > 0 ? `${h.cur.people} people` : `Was ${h.prev.people} people`}
          {h.reasons.length > 1 && <span className="block">Also {h.reasons.slice(1).join("; ").replace(/^./, (c) => c.toLowerCase())}</span>}
        </span>
        {h.tier !== "no-leads" || compare ? <Sparkline values={h.spark} compare={compare} /> : null}
      </div>
    </ClientLink>
  );
}

function QuietCard({ h }: { h: Health }) {
  return (
    <ClientLink h={h} className="flex items-center gap-3 rounded-xl border px-4 py-3 outline-none hover:border-ring focus-visible:ring-2 focus-visible:ring-ring">
      <TierIcon tier={h.tier} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{h.client.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {h.tier === "fine" ? `${h.cur.people} people, ${h.cur.follow ? `${h.cur.follow} follow-up${h.cur.follow > 1 ? "s" : ""}` : "no one waiting"}` : h.headline}
        </p>
      </div>
      {h.tier === "fine" && <Sparkline values={h.spark} width={56} height={20} />}
    </ClientLink>
  );
}

export { TIER_LABEL };
