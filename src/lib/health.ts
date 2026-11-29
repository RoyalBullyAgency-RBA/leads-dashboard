import { supabase } from "@/integrations/supabase/client";
import { functionError } from "@/lib/callsling";
import { oneOf, oneOrNullOf } from "@/lib/one-of";

const HEALTH_STATUSES = ["ok", "failed", "warn", "info", "not-reached"] as const;
export type HealthStatus = (typeof HEALTH_STATUSES)[number];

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
  from_status: HealthStatus | null;
  to_status: HealthStatus;
  changed_at: string;
  message: string | null;
};

const HEALTH_SYSTEMS: {
  system: string;
  label: string;
  rows: { key: string; label: string }[];
}[] = [
  {
    system: "callsling",
    label: "CallSling",
    // In the order a request passes through the chain.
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
      { key: "ring-to", label: "Ring-to numbers" },
    ],
  },
];

export type HealthSection = {
  system: string;
  label: string;
  rows: { key: string; label: string; result: HealthRow | null }[];
};

export function healthSections(rows: HealthRow[]): HealthSection[] {
  const sections: HealthSection[] = HEALTH_SYSTEMS.map(({ system, label, rows: known }) => ({
    system,
    label,
    rows: [
      ...known.map(({ key, label: rowLabel }) => ({
        key,
        label: rowLabel,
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

export function healthRowLabel(system: string, key: string): string {
  const known = HEALTH_SYSTEMS.find((s) => s.system === system);
  const row = known?.rows.find((r) => r.key === key);
  return `${known?.label ?? system} · ${row?.label ?? key}`;
}

export function failingRows(rows: HealthRow[]): HealthRow[] {
  return rows.filter((row) => row.status === "failed");
}

export async function healthRows(): Promise<HealthRow[]> {
  const { data, error } = await supabase
    .from("health")
    .select("system, key, status, checked_at, failing_since, message, retry_at");
  if (error) throw error;
  return data.map((row) => ({ ...row, status: oneOf(HEALTH_STATUSES, row.status) }));
}

export async function healthChanges(
  limit: number,
): Promise<{ changes: HealthChange[]; more: boolean }> {
  const { data, error } = await supabase
    .from("health_changes")
    .select("id, system, key, from_status, to_status, changed_at, message")
    .order("changed_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit + 1);
  if (error) throw error;
  const changes = data.map((change) => ({
    ...change,
    from_status: oneOrNullOf(HEALTH_STATUSES, change.from_status),
    to_status: oneOf(HEALTH_STATUSES, change.to_status),
  }));
  return { changes: changes.slice(0, limit), more: changes.length > limit };
}

export async function checkNow(): Promise<string> {
  const { data, error } = await supabase.functions.invoke<{ message: string }>("health-check-now", {
    method: "POST",
  });
  if (error !== null) throw await functionError("health-check-now", error);
  const message = data?.message ?? "";
  if (message === "") throw new Error("The health-check-now function answered with nothing");
  return message;
}

const ISO_TIME = /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\b/g;

export function localTimesIn(message: string, format: (iso: string) => string): string {
  return message.replace(ISO_TIME, (iso) => format(iso));
}
