// The browser's side of the CallSling connection. Keys go in through set_callsling_key and are
// never read back; status and deliveries come out. See supabase/migrations/*_callsling_connection.sql.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// The generated Database types don't know these tables yet; Lovable regenerates them on sync.
const db = () => supabase as unknown as SupabaseClient;

export type KeyKind = "signature" | "api";

export type ConnectionStatus = {
  signature_key_set_at: string | null;
  api_key_set_at: string | null;
  api_checked_at: string | null;
  api_check_status: number | null;
  api_check_message: string | null;
  last_refused_at: string | null;
  last_refused_reason: string | null;
};

export type StoredDelivery = {
  id: string;
  received_at: string;
  content_type: string | null;
  body: string;
  payload: unknown;
};

export function webhookAddress(): string {
  const base = String(import.meta.env["VITE_SUPABASE_URL"] ?? "").replace(/\/+$/, "");
  return `${base}/functions/v1/callsling-webhook`;
}

export async function connectionStatus(): Promise<ConnectionStatus | null> {
  const { data, error } = await db().rpc("callsling_connection_status");
  if (error) throw error;
  return ((data as ConnectionStatus[] | null) ?? [])[0] ?? null;
}

export async function saveKey(kind: KeyKind, value: string): Promise<void> {
  const { error } = await db().rpc("set_callsling_key", { kind, value });
  if (error) throw error;
}

export async function checkApiKey(): Promise<{ status: number; message: string }> {
  const { data, error } = await db().functions.invoke<{ status: number; message: string }>(
    "callsling-api-check",
    { method: "POST" },
  );
  if (error) {
    // A non-2xx answer carries the function's own reason in its body.
    const body: unknown = await (error as { context?: Response }).context?.json().catch(() => null);
    const reason = (body as { error?: unknown } | null)?.error;
    throw typeof reason === "string" ? new Error(reason) : error;
  }
  if (!data) throw new Error("No answer from the API check");
  return data;
}

export async function recentDeliveries(limit = 50): Promise<StoredDelivery[]> {
  const { data, error } = await db()
    .from("callsling_deliveries")
    .select("id, received_at, content_type, body, payload")
    .order("received_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data as StoredDelivery[] | null) ?? [];
}
