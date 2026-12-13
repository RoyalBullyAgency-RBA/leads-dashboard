// The header's fixed filters: period (presets and custom), compare to previous, source.
import { Calendar, Check, ChevronDown, Tag } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

import { SOURCES, sourceLabel } from "./data";
import { isoOf } from "./metrics";
import { useScope } from "./scope";

const TRIGGER =
  "h-9 gap-2 bg-card px-3 font-normal hover:border-ring hover:bg-card hover:text-foreground";
const ROW =
  "flex h-9 w-full items-center gap-2 rounded-md px-2 text-left text-sm outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring";

function PeriodPicker() {
  const { period, label, w, set, search } = useScope();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(search.from ?? isoOf(w.cur.start));
  const [to, setTo] = useState(search.to ?? isoOf(w.cur.end));
  const presets = [
    { id: "7", label: "Last 7 days" },
    { id: "30", label: "Last 30 days" },
    { id: "90", label: "Last 90 days" },
  ];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className={TRIGGER}>
          <Calendar className="h-4 w-4 text-muted-foreground" aria-hidden />
          <span className="sr-only">Period: </span>
          {label}
          <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-1">
        {presets.map((p) => (
          <button
            key={p.id}
            type="button"
            className={ROW}
            onClick={() => {
              set({ period: p.id === "30" ? undefined : Number(p.id), from: undefined, to: undefined });
              setOpen(false);
            }}
          >
            <span className="w-4">{period === p.id && <Check className="h-4 w-4" strokeWidth={3} aria-hidden />}</span>
            {p.label}
          </button>
        ))}
        <div className="mt-1 border-t px-2 pb-2 pt-3">
          <p className="mb-2 flex items-center gap-2 text-sm">
            <span className="w-4">{period === "custom" && <Check className="h-4 w-4" strokeWidth={3} aria-hidden />}</span>
            Custom range
          </p>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-muted-foreground">
              From
              <input
                type="date"
                value={from}
                min="2026-06-16"
                max="2026-12-13"
                onChange={(e) => setFrom(e.target.value)}
                className="mt-1 h-8 w-full rounded-md border bg-background px-1.5 text-xs text-foreground [color-scheme:dark]"
              />
            </label>
            <label className="text-xs text-muted-foreground">
              To
              <input
                type="date"
                value={to}
                min="2026-06-16"
                max="2026-12-13"
                onChange={(e) => setTo(e.target.value)}
                className="mt-1 h-8 w-full rounded-md border bg-background px-1.5 text-xs text-foreground [color-scheme:dark]"
              />
            </label>
          </div>
          <Button
            size="sm"
            className="mt-3 w-full"
            onClick={() => {
              set({ period: "custom", from, to });
              setOpen(false);
            }}
          >
            Show this range
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function SourcePicker() {
  const { source, set } = useScope();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className={cn(TRIGGER, source && "border-signal/60")}>
          <Tag className="h-4 w-4 text-muted-foreground" aria-hidden />
          <span className="sr-only">Source: </span>
          <span className="max-w-[10rem] truncate">{source ? sourceLabel(source) : "All sources"}</span>
          <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-1">
        {[{ id: "", label: "All sources" }, ...SOURCES].map((s) => (
          <button
            key={s.id}
            type="button"
            className={ROW}
            onClick={() => {
              set({ source: s.id || undefined });
              setOpen(false);
            }}
          >
            <span className="w-4">{(source ?? "") === s.id && <Check className="h-4 w-4" strokeWidth={3} aria-hidden />}</span>
            {s.label}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

export function ScopeBar() {
  const { compare, set } = useScope();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <PeriodPicker />
      <label className="flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground">
        <Switch checked={compare} onCheckedChange={(on) => set({ compare: on ? undefined : 0 })} />
        <span>
          Compare<span className="hidden lg:inline"> to previous</span>
        </span>
      </label>
      <SourcePicker />
    </div>
  );
}
