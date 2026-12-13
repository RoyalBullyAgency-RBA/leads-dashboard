import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  CircleDashed,
  CircleSlash,
  Link2Off,
  MessageSquareMore,
  TrendingDown,
} from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import type { Tier } from "./metrics";
import { TIER_LABEL } from "./metrics";

export const HELP = "text-[0.8125rem] leading-5 text-muted-foreground";

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter((w) => /[A-Za-z]/.test(w[0] ?? ""))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export function ClientMark({ name, size = "sm" }: { name: string; size?: "sm" | "md" | "lg" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md border bg-muted font-semibold text-muted-foreground",
        size === "sm" && "h-6 w-6 text-[0.625rem]",
        size === "md" && "h-8 w-8 text-xs",
        size === "lg" && "h-10 w-10 text-sm",
      )}
    >
      {initials(name)}
    </span>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pb-8">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold leading-8 tracking-tight">{title}</h1>
        {description && <p className={cn(HELP, "mt-1 max-w-[70ch]")}>{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </div>
  );
}

export function SectionTitle({ children, count, aside }: { children: ReactNode; count?: number; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-4">
      <h2 className="text-base font-semibold leading-6">
        {children}
        {count !== undefined && <span className="ml-2 font-normal text-muted-foreground">{count}</span>}
      </h2>
      {aside}
    </div>
  );
}

const TIER_ICON: Record<Tier, typeof Check> = {
  never: AlertCircle,
  follow: MessageSquareMore,
  drop: TrendingDown,
  "no-leads": CircleSlash,
  "no-data": CircleDashed,
  "no-link": Link2Off,
  fine: Check,
};

export const tierTone = (t: Tier) =>
  t === "never" ? "text-attention" : t === "follow" || t === "drop" ? "text-watch" : "text-muted-foreground";

export function TierBadge({ tier, className }: { tier: Tier; className?: string }) {
  const Icon = TIER_ICON[tier];
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium", tierTone(tier), className)}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {TIER_LABEL[tier]}
    </span>
  );
}

export function TierIcon({ tier, className }: { tier: Tier; className?: string }) {
  const Icon = TIER_ICON[tier];
  return <Icon className={cn("h-4 w-4 shrink-0", tierTone(tier), className)} aria-hidden />;
}

/**
 * A change on the previous period. `kind` says what direction is bad:
 * "volume" (a sharp fall is worth watching) or "problem" (any rise is bad).
 */
export function Delta({
  cur,
  prev,
  kind,
  days,
  short,
}: {
  cur: number;
  prev: number;
  kind: "volume" | "problem";
  days: number;
  short?: boolean;
}) {
  const diff = cur - prev;
  if (prev === 0 && cur === 0) return <span className="text-xs text-muted-foreground">Same as before</span>;
  const pct = prev === 0 ? null : Math.round((diff / prev) * 100);
  const bad = kind === "problem" ? diff > 0 : pct !== null && pct <= -40;
  const tone = bad ? (kind === "problem" ? "text-attention" : "text-watch") : "text-muted-foreground";
  const Arrow = diff >= 0 ? ArrowUpRight : ArrowDownRight;
  let text: string;
  if (diff === 0) text = "Same as before";
  else if (kind === "volume" && pct !== null) text = `${pct > 0 ? "+" : ""}${pct}%`;
  else text = `${diff > 0 ? "+" : ""}${diff}`;
  return (
    <span className={cn("inline-flex items-center gap-0.5 whitespace-nowrap text-xs", tone)} title={`${prev} in the previous ${days} days`}>
      {diff !== 0 && <Arrow className="h-3.5 w-3.5" aria-hidden />}
      {text}
      {!short && <span className="ml-1 text-muted-foreground">was {prev}</span>}
    </span>
  );
}

/** 12-point sparkline: the previous period quiet, the current one in the accent. */
export function Sparkline({
  values,
  compare = true,
  width = 96,
  height = 28,
  label,
}: {
  values: number[];
  compare?: boolean;
  width?: number;
  height?: number;
  label?: string;
}) {
  const n = values.length;
  const half = n / 2;
  const max = Math.max(1, ...values);
  const pad = 4;
  const x = (i: number) => pad + (i * (width - pad * 2)) / (n - 1);
  const y = (v: number) => height - pad - (v * (height - pad * 2)) / max;
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const prevPath = `M${pts.slice(0, half + 1).join(" L")}`;
  const curPath = `M${pts.slice(half).join(" L")}`;
  const last = values[n - 1]!;
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label ?? `People per stretch: ${values.join(", ")}`}
      className="shrink-0 overflow-visible"
    >
      <title>{label ?? `Previous: ${values.slice(0, half).join(", ")}. This period: ${values.slice(half).join(", ")}`}</title>
      {compare && <path d={prevPath} fill="none" stroke="var(--faint)" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />}
      <path d={curPath} fill="none" stroke="var(--signal)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(n - 1)} cy={y(last)} r={3} fill="var(--signal)" stroke="var(--card)" strokeWidth={2} />
    </svg>
  );
}

/** Missing or partial data, said plainly. */
export function Plain({ icon: Icon, title, children, action }: { icon?: typeof Check; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed px-5 py-6">
      <div className="flex items-center gap-2">
        {Icon && <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />}
        <p className="text-sm font-medium">{title}</p>
      </div>
      {children && <div className={cn(HELP, "max-w-[60ch]")}>{children}</div>}
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export function StatTile({
  label,
  value,
  delta,
  tone,
  hint,
}: {
  label: string;
  value: ReactNode;
  delta?: ReactNode;
  tone?: "attention" | "watch";
  hint?: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <p className="text-[0.8125rem] text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 text-3xl font-semibold leading-9 tracking-tight",
          tone === "attention" && "text-attention",
          tone === "watch" && "text-watch",
        )}
      >
        {value}
      </p>
      <div className="mt-1 min-h-5">{delta}</div>
      {hint && <p className={cn(HELP, "mt-0.5")}>{hint}</p>}
    </div>
  );
}
