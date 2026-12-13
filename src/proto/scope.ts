import { useNavigate, useRouterState, useSearch } from "@tanstack/react-router";

import { CLIENTS } from "./data";
import { periodLabel, windowOf } from "./metrics";

export type ScopeSearch = {
  period?: number | string;
  compare?: number | string;
  source?: string;
  from?: string;
  to?: string;
  dir?: string;
  state?: string;
  person?: string;
};

const SCOPE_KEYS = ["period", "compare", "source", "from", "to", "dir"] as const;

/** The shared scope's own params, to carry onto every link. */
export function keep(prev: ScopeSearch): ScopeSearch {
  const out: ScopeSearch = {};
  for (const k of SCOPE_KEYS) if (prev[k] !== undefined) (out as any)[k] = prev[k];
  return out;
}

export function useScope() {
  const s = useSearch({ strict: false }) as ScopeSearch;
  const navigate = useNavigate();
  const period = String(s.period ?? "30");
  const compare = String(s.compare ?? "1") !== "0";
  const source = s.source || undefined;
  const w = windowOf(period, s.from, s.to);
  const label = periodLabel(period, w);
  const set = (patch: Partial<ScopeSearch>) =>
    navigate({
      to: ".",
      search: (prev: any) => {
        const next = { ...prev, ...patch };
        for (const k of Object.keys(next)) if (next[k] === undefined || next[k] === "") delete next[k];
        return next;
      },
      replace: true,
    } as any);
  return { period, compare, source, w, label, set, search: s };
}

export function useClientOnPage() {
  const path = useRouterState({ select: (st) => st.location.pathname });
  const m = path.match(/^\/clients\/([^/]+)/);
  return m ? (CLIENTS.find((c) => c.id === m[1]) ?? null) : null;
}

export const compareLabel = (days: number) => `previous ${days} days`;
