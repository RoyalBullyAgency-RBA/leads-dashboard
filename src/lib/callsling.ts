// The browser's side of the CallSling connection. The two keys are Lovable Cloud secrets; the
// browser only sees their masked hints and the API key's fingerprint. Status and deliveries come out of the database. See
// supabase/migrations/*_callsling_*.sql and supabase/functions/_shared/callsling-keys.ts.
import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// The generated Database types don't know these tables yet; Lovable regenerates them on sync.
const db = () => supabase as unknown as SupabaseClient;

export type ConnectionStatus = {
  api_checked_at: string | null;
  api_checked_key_fingerprint: string | null;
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

export type KeyHints = {
  signatureKeyHint: string | null;
  apiKeyHint: string | null;
  apiKeyFingerprint: string | null;
};

// The Lovable Cloud secret each key lives in, for the page's instructions.
export const SECRET_NAMES = {
  signature: "CALLSLING_SIGNATURE_KEY",
  api: "CALLSLING_API_KEY",
} as const;

export function webhookAddress(): string {
  const base = String(import.meta.env["VITE_SUPABASE_URL"] ?? "").replace(/\/+$/, "");
  return `${base}/functions/v1/callsling-webhook`;
}

export async function connectionStatus(): Promise<ConnectionStatus | null> {
  const { data, error } = await db().rpc("callsling_connection_status");
  if (error) throw error;
  return ((data as ConnectionStatus[] | null) ?? [])[0] ?? null;
}

export async function keyHints(): Promise<KeyHints> {
  const { data, error } = await db().functions.invoke<KeyHints>("callsling-keys", {
    method: "GET",
  });
  if (error) throw await functionError("callsling-keys", error);
  if (!data) throw new Error("The callsling-keys function answered with nothing");
  return data;
}

export async function checkApiKey(): Promise<{ status: number; message: string }> {
  const { data, error } = await db().functions.invoke<{ status: number; message: string }>(
    "callsling-api-check",
    { method: "POST" },
  );
  if (error) throw await functionError("callsling-api-check", error);
  if (!data) throw new Error("The callsling-api-check function answered with nothing");
  return data;
}

// What a Call Reports import did, as the callsling-import function answers it
// (supabase/functions/_shared/callsling-import.ts).
export type ImportCounts = {
  company: string;
  added: number;
  updated: number;
  alreadyHere: number;
  unreadable: number;
};

export type ImportSummary = {
  rowsRead: number;
  companies: ImportCounts[];
  unreadable: { line: number; company: string; reason: string }[];
};

// Sends the file's text as it is; the function checks and reads it. A refused file throws with
// the function's own plain message.
export async function importCallReports(fileName: string, csv: string): Promise<ImportSummary> {
  const { data, error } = await db().functions.invoke<{ importId: string; summary: ImportSummary }>(
    "callsling-import",
    { method: "POST", body: { fileName, csv } },
  );
  if (error) throw await functionError("callsling-import", error);
  if (!data?.summary) throw new Error("The callsling-import function answered with nothing");
  return data.summary;
}

// Says which function failed and how. A non-2xx answer carries the function's own reason in its
// body. A function that isn't deployed fails the browser's CORS preflight with a 404, which reaches
// us only as a failed request with no body.
async function functionError(name: string, error: unknown): Promise<Error> {
  if (error instanceof FunctionsHttpError) {
    const response = error.context as Response;
    const body: unknown = await response.json().catch(() => null);
    const reason = (body as { error?: unknown } | null)?.error;
    if (typeof reason === "string") return new Error(reason);
    if (response.status === 404) {
      return new Error(`The ${name} function isn't deployed on Lovable Cloud yet.`);
    }
    return new Error(`The ${name} function failed (HTTP ${response.status}).`);
  }
  if (error instanceof FunctionsFetchError) {
    return new Error(
      `Couldn't reach the ${name} function on Lovable Cloud. Usually it isn't deployed yet; otherwise the connection dropped.`,
    );
  }
  if (error instanceof FunctionsRelayError) {
    return new Error(`Lovable Cloud couldn't start the ${name} function.`);
  }
  return error instanceof Error ? error : new Error(String(error));
}

// Every stored delivery, a page at a time (the database returns at most 1000 rows per request).
// A delivery arriving mid-read shifts the pages down, so a row can come back twice; keyed by id,
// it is kept once.
export async function allDeliveries(): Promise<StoredDelivery[]> {
  const page = 1000;
  const all = new Map<string, StoredDelivery>();
  for (let from = 0; ; from += page) {
    const { data, error } = await db()
      .from("callsling_deliveries")
      .select("id, received_at, content_type, body, payload")
      .order("received_at", { ascending: false })
      .order("id")
      .range(from, from + page - 1);
    if (error) throw error;
    const rows = (data as StoredDelivery[] | null) ?? [];
    for (const row of rows) all.set(row.id, row);
    if (rows.length < page) return [...all.values()];
  }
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
