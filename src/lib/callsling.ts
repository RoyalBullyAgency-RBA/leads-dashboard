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

// A row read from CallSling's API, kept as received (#68,
// supabase/migrations/*_callsling_api_rows.sql). Each version of a row is its own record.
export type StoredApiRow = {
  id: string;
  kind: "call" | "text" | "tracking_number" | "company" | "campaign";
  // CallSling's own ID for the row; null for a row that carried none.
  callsling_id: string | null;
  // The history copy of 2026-10-20, or the 15-minute sync (#69).
  feed: "history" | "sync";
  read_at: string;
  stored_at: string;
  body: string;
  payload: unknown;
};

// The 15-minute sync's last run (#69, supabase/migrations/*_callsling_sync.sql). Null until the
// first run.
export type SyncStatus = {
  last_run_started_at: string | null;
  last_run_ended_at: string | null;
  // As supabase/functions/_shared/callsling-sync.ts names them (SyncOutcome).
  last_run_outcome: "done" | "out-of-time" | "waiting" | "rate-limited" | "failed" | null;
  last_run_message: string | null;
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

export async function syncStatus(): Promise<SyncStatus | null> {
  const { data, error } = await db()
    .from("callsling_sync")
    .select("last_run_started_at, last_run_ended_at, last_run_outcome, last_run_message")
    .limit(1);
  if (error) throw error;
  return ((data as SyncStatus[] | null) ?? [])[0] ?? null;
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

// Says which function failed and how. A non-2xx answer carries the function's own reason in its
// body. A function that isn't deployed fails the browser's CORS preflight with a 404, which reaches
// us only as a failed request with no body.
export async function functionError(name: string, error: unknown): Promise<Error> {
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

// The API rows Messages are read from, a page at a time like the deliveries: calls and texts
// (#70), and the tracking numbers and campaigns that give each its campaign and time zone.
// Companies are kept but not read here.
export async function allApiRows(): Promise<StoredApiRow[]> {
  const page = 1000;
  const all = new Map<string, StoredApiRow>();
  for (let from = 0; ; from += page) {
    const { data, error } = await db()
      .from("callsling_api_rows")
      .select("id, kind, callsling_id, feed, read_at, stored_at, body, payload")
      .in("kind", ["call", "text", "tracking_number", "campaign"])
      .order("stored_at", { ascending: false })
      .order("id")
      .range(from, from + page - 1);
    if (error) throw error;
    const rows = (data as StoredApiRow[] | null) ?? [];
    for (const row of rows) all.set(row.id, row);
    if (rows.length < page) return [...all.values()];
  }
}

// A call's recording as the app keeps it (#71, supabase/migrations/*_callsling_recordings.sql):
// queued when CallSling's API names it, then copied by the download step every 5 minutes.
export type StoredRecording = {
  call_id: string;
  // Null until the copy is kept.
  stored_at: string | null;
  // Why the last try failed; the download step tries again later.
  last_error: string | null;
  attempts: number;
  last_tried_at: string | null;
  // Set once CallSling no longer has it (#99); it isn't tried again.
  gone_at: string | null;
};

export const RECORDINGS_BUCKET = "callsling-recordings";

// Every call's recording state, a page at a time like the deliveries.
export async function allRecordings(): Promise<StoredRecording[]> {
  const page = 1000;
  const all = new Map<string, StoredRecording>();
  for (let from = 0; ; from += page) {
    const { data, error } = await db()
      .from("callsling_recordings")
      .select("call_id, stored_at, last_error, attempts, last_tried_at, gone_at")
      .order("call_id")
      .range(from, from + page - 1);
    if (error) throw error;
    const rows = (data as StoredRecording[] | null) ?? [];
    for (const row of rows) all.set(row.call_id, row);
    if (rows.length < page) return [...all.values()];
  }
}

// An address the browser plays a kept recording from, good for 6 hours: the bucket is private.
export const RECORDING_ADDRESS_SECONDS = 6 * 3600;

export async function recordingAddress(callId: string): Promise<string> {
  const { data, error } = await db()
    .storage.from(RECORDINGS_BUCKET)
    .createSignedUrl(callId, RECORDING_ADDRESS_SECONDS);
  if (error) throw error;
  return data.signedUrl;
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
