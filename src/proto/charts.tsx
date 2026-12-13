import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import { SOURCES } from "./data";
import { dayLabel, type Window } from "./metrics";

function useWidth(initial = 640) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function niceMax(v: number) {
  if (v <= 4) return 4;
  if (v <= 6) return 6;
  if (v <= 8) return 8;
  if (v <= 10) return 10;
  const step = v <= 20 ? 5 : 10;
  return Math.ceil(v / step) * step;
}

export type Bucket = { start: number; end: number; cur: number; prev: number };

/** Buckets for the trend: a day each up to 31 days, else a week each. */
export function bucketsOf(w: Window, counts: (r: { start: number; end: number }) => number): { unit: "day" | "week"; buckets: Bucket[] } {
  const unit = w.days > 31 ? "week" : "day";
  const size = unit === "day" ? 1 : 7;
  const buckets: Bucket[] = [];
  for (let s = w.cur.start; s <= w.cur.end; s += size) {
    const e = Math.min(w.cur.end, s + size - 1);
    const off = w.cur.start - w.prev.start;
    buckets.push({ start: s, end: e, cur: counts({ start: s, end: e }), prev: counts({ start: s - off, end: e - off }) });
  }
  return { unit, buckets };
}

/** Leads per day (or week) as columns, the previous period as a faint step line behind them. */
export function TrendChart({ buckets, unit, compare, days }: { buckets: Bucket[]; unit: "day" | "week"; compare: boolean; days: number }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const height = 220;
  const m = { t: 12, r: 8, b: 28, l: 28 };
  const iw = Math.max(100, width - m.l - m.r);
  const ih = height - m.t - m.b;
  const max = niceMax(Math.max(1, ...buckets.map((b) => Math.max(b.cur, compare ? b.prev : 0))));
  const slot = iw / buckets.length;
  const bw = Math.min(24, Math.max(2, slot - 2));
  const x = (i: number) => m.l + i * slot + slot / 2;
  const y = (v: number) => m.t + ih - (v / max) * ih;
  const ticks = [0, max / 2, max];
  const labelEvery = Math.ceil(buckets.length / Math.max(2, Math.floor(iw / 70)));
  const name = (b: Bucket) => (unit === "day" ? dayLabel(b.start) : `Week of ${dayLabel(b.start)}`);
  const prevPath = buckets
    .map((b, i) => `${i === 0 ? "M" : "L"}${(m.l + i * slot).toFixed(1)},${y(b.prev).toFixed(1)} L${(m.l + (i + 1) * slot).toFixed(1)},${y(b.prev).toFixed(1)}`)
    .join(" ");
  const h = hover !== null ? buckets[hover] : null;
  const off = days;

  return (
    <div ref={ref}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px] bg-signal" aria-hidden />
            People per {unit}
          </span>
          {compare && (
            <span className="flex items-center gap-1.5">
              <span className="h-0 w-4 border-t-[1.5px] border-faint" aria-hidden />
              Previous {days} days
            </span>
          )}
        </div>
        <button type="button" className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={() => setTable(!table)}>
          {table ? "Show chart" : "Show as table"}
        </button>
      </div>
      {table ? (
        <div className="max-h-[220px] overflow-y-auto rounded-md border">
          <table className="w-full text-sm tabular-nums">
            <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">{unit === "day" ? "Day" : "Week"}</th>
                <th className="px-3 py-2 text-right font-medium">People</th>
                {compare && <th className="px-3 py-2 text-right font-medium">Previous period</th>}
              </tr>
            </thead>
            <tbody>
              {buckets.map((b) => (
                <tr key={b.start} className="border-t">
                  <td className="px-3 py-1.5">{name(b)}</td>
                  <td className="px-3 py-1.5 text-right">{b.cur}</td>
                  {compare && <td className="px-3 py-1.5 text-right text-muted-foreground">{b.prev}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          <svg width={width} height={height} role="img" aria-label={`People per ${unit} across the period`} onPointerLeave={() => setHover(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
                <text x={m.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
                  {t}
                </text>
              </g>
            ))}
            {hover !== null && <rect x={m.l + hover * slot} y={m.t} width={slot} height={ih} fill="var(--accent)" opacity={0.5} />}
            {buckets.map((b, i) => {
              const top = y(b.cur);
              const hgt = m.t + ih - top;
              if (b.cur === 0) return null;
              const r = Math.min(4, bw / 2, hgt);
              const x0 = x(i) - bw / 2;
              return (
                <path
                  key={b.start}
                  d={`M${x0},${m.t + ih} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + bw - r} Q${x0 + bw},${top} ${x0 + bw},${top + r} V${m.t + ih} Z`}
                  fill="var(--signal)"
                  opacity={hover === null || hover === i ? 1 : 0.55}
                />
              );
            })}
            {compare && <path d={prevPath} fill="none" stroke="var(--faint)" strokeWidth={1.5} strokeLinejoin="round" />}
            {buckets.map((b, i) =>
              i % labelEvery === 0 ? (
                <text key={b.start} x={x(i)} y={height - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">
                  {dayLabel(b.start)}
                </text>
              ) : null,
            )}
            {buckets.map((b, i) => (
              <rect
                key={`hit-${b.start}`}
                x={m.l + i * slot}
                y={m.t}
                width={slot}
                height={ih}
                fill="transparent"
                tabIndex={0}
                aria-label={`${name(b)}: ${b.cur} people${compare ? `, previous period ${b.prev}` : ""}`}
                onPointerEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="outline-none"
              />
            ))}
          </svg>
          {h && hover !== null && (
            <div
              className="pointer-events-none absolute z-10 min-w-[9rem] rounded-md border bg-popover px-3 py-2 text-xs shadow-lg"
              style={{ left: Math.min(Math.max(0, x(hover) - 72), width - 150), top: 0 }}
            >
              <p className="mb-1 text-muted-foreground">{name(h)}</p>
              <p className="flex items-center gap-2">
                <span className="h-0 w-3 border-t-2 border-signal" aria-hidden />
                <span className="font-semibold tabular-nums">{h.cur}</span>
                <span className="text-muted-foreground">people</span>
              </p>
              {compare && (
                <p className="flex items-center gap-2">
                  <span className="h-0 w-3 border-t-[1.5px] border-faint" aria-hidden />
                  <span className="font-semibold tabular-nums">{h.prev}</span>
                  <span className="text-muted-foreground">{dayLabel(h.start - off)}</span>
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** People by source as thin bars. Clicking one filters the page by it; clicking it again clears. */
export function SourceBars({
  counts,
  prev,
  compare,
  selected,
  onPick,
}: {
  counts: Map<string, number>;
  prev: Map<string, number>;
  compare: boolean;
  selected?: string;
  onPick: (id: string | undefined) => void;
}) {
  const rows = SOURCES.map((s) => ({ ...s, n: counts.get(s.id) ?? 0, p: prev.get(s.id) ?? 0 }))
    .filter((r) => r.n > 0 || r.p > 0 || r.id === selected)
    .sort((a, b) => b.n - a.n);
  const max = Math.max(1, ...rows.map((r) => r.n));
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No leads in this period.</p>;
  return (
    <ul className="space-y-0.5">
      {rows.map((r) => {
        const on = selected === r.id;
        const dim = selected && !on;
        return (
          <li key={r.id}>
            <button
              type="button"
              aria-pressed={on}
              title={compare ? `${r.n} people, ${r.p} in the previous period` : `${r.n} people`}
              onClick={() => onPick(on ? undefined : r.id)}
              className={cn(
                "group grid w-full grid-cols-[minmax(7rem,11rem)_1fr] items-center gap-3 rounded-md px-2 py-1.5 text-left outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring",
                on && "bg-accent/60",
              )}
            >
              <span className={cn("truncate text-sm", dim && "text-muted-foreground")}>{r.label}</span>
              <span className="flex items-center gap-2">
                <span
                  className={cn("h-2.5 rounded-r-[4px] bg-signal transition-opacity", dim && "opacity-30")}
                  style={{ width: `${(r.n / max) * 80}%`, minWidth: r.n > 0 ? 3 : 0 }}
                />
                <span className="text-sm tabular-nums text-foreground">{r.n}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
