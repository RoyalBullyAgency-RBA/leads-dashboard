// The browser's side of Health (#96, spec #95): one row per dependency the app relies on, and every
// change of a row's status (supabase/migrations/*_health.sql). The rows are recorded by the
// database's own check, the sync, the recordings step and "Check now"; a row's label and its place
// on the page live here.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { functionError } from "@/lib/callsling";

// The generated Database types don't know these tables yet; Lovable regenerates them on sync.
const db = () => supabase as unknown as SupabaseClient;

// Only `failed` makes the red mark (Stefan, #95).
export type HealthStatus = "ok" | "failed" | "warn" | "info" | "not-reached";

export type HealthRow = {
  system: string;
  key: string;
  status: HealthStatus;
  checked_at: string;
  failing_since: string | null;
  message: string | null;
  retry_at: string | null;
};

export type HealthChange = {
  id: number;
  system: string;
  key: string;
  // Null for a row's first result.
  from_status: HealthStatus | null;
  to_status: HealthStatus;
  changed_at: string;
  message: string | null;
};

// Each system's section, in the page's order, with its rows in theirs. A later effort (Resend) adds
// its system here and records its rows under it.
export const HEALTH_SYSTEMS: {
  system: string;
  label: string;
  rows: { key: string; label: string }[];
}[] = [
  {
    system: "callsling",
    label: "CallSling",
    // The chain first, in the order a request passes it (our server, then the relay's secret, then
    // CallSling's allowlist, the API key and the rate limit), then the rest.
    rows: [
      { key: "server", label: "Our server" },
      { key: "relay-secret", label: "Relay secret" },
      { key: "allowlist", label: "CallSling's allowlist" },
      { key: "api-key", label: "API key" },
      { key: "rate-limit", label: "Rate limit" },
      { key: "recordings", label: "Recordings" },
      { key: "sync", label: "15-minute sync" },
      { key: "webhook", label: "Webhook" },
      { key: "refused-deliveries", label: "Refused deliveries" },
      { key: "signature-key", label: "Signature key" },
    ],
  },
  {
    system: "facade-email",
    label: "Facade email",
    // The last copy received, the last refusal and the copies to unknown domains
    // (check_facade_email_health(), *_facade_email_copies.sql, #200).
    rows: [{ key: "copy", label: "Facade email copy" }],
  },
];

export type HealthSection = {
  system: string;
  label: string;
  // A row nothing has recorded yet has no result.
  rows: { key: string; label: string; result: HealthRow | null }[];
};

// The page's sections: the known systems' rows in their order, then any row recorded under a key
// or system the page doesn't know yet, by its key, so nothing recorded goes unseen.
export function healthSections(rows: HealthRow[]): HealthSection[] {
  const sections: HealthSection[] = HEALTH_SYSTEMS.map(({ system, label, rows: known }) => ({
    system,
    label,
    rows: [
      ...known.map(({ key, label }) => ({
        key,
        label,
        result: rows.find((row) => row.system === system && row.key === key) ?? null,
      })),
      ...rows
        .filter((row) => row.system === system && !known.some((k) => k.key === row.key))
        .sort((a, b) => a.key.localeCompare(b.key))
        .map((row) => ({ key: row.key, label: row.key, result: row })),
    ],
  }));
  const others = [...new Set(rows.map((row) => row.system))]
    .filter((system) => !HEALTH_SYSTEMS.some((s) => s.system === system))
    .sort();
  for (const system of others) {
    sections.push({
      system,
      label: system,
      rows: rows
        .filter((row) => row.system === system)
        .sort((a, b) => a.key.localeCompare(b.key))
        .map((row) => ({ key: row.key, label: row.key, result: row })),
    });
  }
  return sections;
}

// "CallSling · API key", for a change in the log.
export function healthRowLabel(system: string, key: string): string {
  const known = HEALTH_SYSTEMS.find((s) => s.system === system);
  const row = known?.rows.find((r) => r.key === key);
  return `${known?.label ?? system} · ${row?.label ?? key}`;
}

export function failingRows(rows: HealthRow[]): HealthRow[] {
  return rows.filter((row) => row.status === "failed");
}

export async function healthRows(): Promise<HealthRow[]> {
  const { data, error } = await db()
    .from("health")
    .select("system, key, status, checked_at, failing_since, message, retry_at");
  if (error) throw error;
  return (data as HealthRow[] | null) ?? [];
}

// The latest `limit` changes, newest first, and whether there are older ones.
export async function healthChanges(
  limit: number,
): Promise<{ changes: HealthChange[]; more: boolean }> {
  const { data, error } = await db()
    .from("health_changes")
    .select("id, system, key, from_status, to_status, changed_at, message")
    .order("changed_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit + 1);
  if (error) throw error;
  const changes = (data as HealthChange[] | null) ?? [];
  return { changes: changes.slice(0, limit), more: changes.length > limit };
}

// Runs the checks on the spot (supabase/functions/health-check-now, #100); what it did, in a line.
export async function checkNow(): Promise<string> {
  const { data, error } = await db().functions.invoke<{ message: string }>("health-check-now", {
    method: "POST",
  });
  if (error) throw await functionError("health-check-now", error);
  if (!data?.message) throw new Error("The health-check-now function answered with nothing");
  return data.message;
}

// A message's times are written in ISO 8601 (UTC); each is shown in the browser's time zone.
const ISO_TIME = /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\b/g;

export function localTimesIn(message: string, format: (iso: string) => string): string {
  return message.replace(ISO_TIME, (iso) => format(iso));
}
