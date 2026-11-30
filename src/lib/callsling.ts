import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
  type FunctionInvokeOptions,
} from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { oneOf } from "@/lib/one-of";

export type StoredDelivery = {
  id: string;
  received_at: string;
  content_type: string | null;
  body: string;
  payload: unknown;
};

const API_ROW_KINDS = ["call", "text", "tracking_number", "company", "campaign"] as const;
const API_ROW_FEEDS = ["history", "sync"] as const;

export type StoredApiRow = {
  id: string;
  kind: (typeof API_ROW_KINDS)[number];
  callsling_id: string | null;
  feed: (typeof API_ROW_FEEDS)[number];
  read_at: string;
  stored_at: string;
  body: string;
  payload: unknown;
};

export function webhookAddress(): string {
  const base = String(import.meta.env["VITE_SUPABASE_URL"] ?? "").replace(/\/+$/, "");
  return `${base}/functions/v1/callsling-webhook`;
}

// The SDK types a failure as any and takes the caller's word for the answer's shape, so both are
// read here as unknown.
export async function invokeFunction(
  name: string,
  options: FunctionInvokeOptions,
): Promise<unknown> {
  const answer = await supabase.functions.invoke(name, options);
  const failure: unknown = answer.error;
  if (failure !== null) throw await functionError(name, failure);
  const data: unknown = answer.data;
  return data;
}

/** The answer's text field `key`, or "" when the answer has none. */
export function textIn(answer: unknown, key: string): string {
  if (typeof answer !== "object" || answer === null) return "";
  const value: unknown = Object.entries(answer).find(([name]) => name === key)?.[1];
  return typeof value === "string" ? value : "";
}

// A function that isn't deployed fails the CORS preflight, which reaches us as a failed request
// with no body.
export async function functionError(name: string, error: unknown): Promise<Error> {
  if (error instanceof FunctionsHttpError && error.context instanceof Response) {
    const response = error.context;
    const body: unknown = await response.json().catch(() => null);
    const reason = typeof body === "object" && body !== null && "error" in body ? body.error : null;
    if (typeof reason === "string") return new Error(reason);
    if (response.status === 404) {
      return new Error(`The ${name} function isn't deployed on Lovable Cloud yet.`);
    }
    return new Error(`The ${name} function failed (HTTP ${String(response.status)}).`);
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

// A delivery arriving mid-read shifts the pages, so a row can come back twice.
export async function allDeliveries(): Promise<StoredDelivery[]> {
  const page = 1000;
  const all = new Map<string, StoredDelivery>();
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase
      .from("callsling_deliveries")
      .select("id, received_at, content_type, body, payload")
      .order("received_at", { ascending: false })
      .order("id")
      .range(from, from + page - 1);
    if (error) throw error;
    const rows = data;
    for (const row of rows) all.set(row.id, row);
    if (rows.length < page) return [...all.values()];
  }
}

export async function allApiRows(): Promise<StoredApiRow[]> {
  const page = 1000;
  const all = new Map<string, StoredApiRow>();
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase
      .from("callsling_api_rows")
      .select("id, kind, callsling_id, feed, read_at, stored_at, body, payload")
      .in("kind", ["call", "text", "tracking_number", "campaign"])
      .order("stored_at", { ascending: false })
      .order("id")
      .range(from, from + page - 1);
    if (error) throw error;
    for (const row of data) {
      all.set(row.id, {
        ...row,
        kind: oneOf(API_ROW_KINDS, row.kind),
        feed: oneOf(API_ROW_FEEDS, row.feed),
      });
    }
    if (data.length < page) return [...all.values()];
  }
}

export type StoredRecording = {
  call_id: string;
  stored_at: string | null;
  last_error: string | null;
  attempts: number;
  last_tried_at: string | null;
  gone_at: string | null;
};

const RECORDINGS_BUCKET = "callsling-recordings";

export async function allRecordings(): Promise<StoredRecording[]> {
  const page = 1000;
  const all = new Map<string, StoredRecording>();
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase
      .from("callsling_recordings")
      .select("call_id, stored_at, last_error, attempts, last_tried_at, gone_at")
      .order("call_id")
      .range(from, from + page - 1);
    if (error) throw error;
    const rows = data;
    for (const row of rows) all.set(row.call_id, row);
    if (rows.length < page) return [...all.values()];
  }
}

// No signed address: one would outlive its holder's removal from staff. Uncached with its own
// nonce, so neither the browser nor Supabase's CDN answers a Play without Storage's staff check.
export async function recordingAudio(callId: string): Promise<Blob> {
  const { data, error } = await supabase.storage
    .from(RECORDINGS_BUCKET)
    .download(callId, { cacheNonce: crypto.randomUUID() }, { cache: "no-store" });
  if (error) throw error;
  return data;
}

export async function recentDeliveries(limit = 50): Promise<StoredDelivery[]> {
  const { data, error } = await supabase
    .from("callsling_deliveries")
    .select("id, received_at, content_type, body, payload")
    .order("received_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data;
}
