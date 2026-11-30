import type { ActivityFilters } from "@/components/client-activity";
import { CAPTURED_CHANNELS } from "@/lib/channels";
import { LEAD_STATES, type LeadState } from "@/lib/leads";
import { searchText } from "@/lib/search";

export type ActivitySearch = { source?: string } & ActivityFilters;

export const SIDES = ["person", "client"] as const;

export function activitySearch(search: Record<string, unknown>): ActivitySearch {
  const out: ActivitySearch = {};
  const source = searchText(search["source"]);
  if (source !== undefined) out.source = source;
  const channel = CAPTURED_CHANNELS.find((c) => c === search["channel"]);
  if (channel !== undefined) out.channel = channel;
  const from = SIDES.find((s) => s === search["from"]);
  if (from !== undefined) out.from = from;
  return out;
}

export type LeadsSearch = { source?: string; tab?: LeadState; lead?: string };

export function leadsSearch(search: Record<string, unknown>): LeadsSearch {
  const out: LeadsSearch = {};
  const source = searchText(search["source"]);
  if (source !== undefined) out.source = source;
  const tab = LEAD_STATES.find((state) => state === search["tab"]);
  if (tab !== undefined) out.tab = tab;
  const lead = searchText(search["lead"]);
  if (lead !== undefined) out.lead = lead;
  return out;
}
