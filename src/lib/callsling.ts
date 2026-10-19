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

// A Call Reports import (#42), as the views read it: its file's text stays in the database.
// removed_at is null while it is live; a removed import stays listed (#44).
export type CallSlingImport = {
  id: string;
  uploaded_at: string;
  uploaded_by_email: string | null;
  file_name: string;
  // What the upload answered, kept for the list of past imports.
  summary: ImportSummary;
  removed_at: string | null;
  removed_by_email: string | null;
};

// One readable row of an import, with every column as the CSV gave it.
export type CallSlingImportRow = {
  import_id: string;
  // The file's line the row starts on; the header is line 1.
  line: number;
  call_id: string;
  // Date & Time, read from US Eastern into an instant by the import function.
  called_at: string;
  row: Record<string, string>;
};

// The Call Reports columns, in the export's order, as the import function checks them
// (supabase/functions/_shared/callsling-import.ts).
export const CALL_REPORTS_COLUMNS = [
  "Company",
  "Source",
  "Date & Time",
  "Caller Number",
  "Tracking Number",
  "Location",
  "Call Status",
  "Duration",
  "Tag",
  "Recording",
  "Notes",
] as const;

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

// Removes an import (#44): the function marks it removed with who and when, and its calls stop
// counting. A refusal throws with the function's own plain message.
export async function removeImport(importId: string): Promise<void> {
  const { error } = await db().functions.invoke("callsling-import", {
    method: "POST",
    body: { remove: importId },
  });
  if (error) throw await functionError("callsling-import", error);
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

// The database returns at most this many rows per request.
const PAGE = 1000;

// Every row a query gives, a page at a time, in the query's order, which must be stable. A row
// added mid-read can shift the pages, so one may come back twice; keyed, it is kept once.
async function allPages<T>(
  read: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
  key: (row: T) => string,
): Promise<T[]> {
  const all = new Map<string, T>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await read(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data as T[] | null) ?? [];
    for (const row of rows) all.set(key(row), row);
    if (rows.length < PAGE) return [...all.values()];
  }
}

// Every stored delivery.
export async function allDeliveries(): Promise<StoredDelivery[]> {
  return allPages<StoredDelivery>(
    (from, to) =>
      db()
        .from("callsling_deliveries")
        .select("id, received_at, content_type, body, payload")
        .order("received_at", { ascending: false })
        .order("id")
        .range(from, to),
    (delivery) => delivery.id,
  );
}

// Every Call Reports import, live and removed, without its file's text. Oldest first, so an
// upload made mid-read lands on the last page rather than shifting the others.
export async function listImports(): Promise<CallSlingImport[]> {
  return allPages<CallSlingImport>(
    (from, to) =>
      db()
        .from("callsling_imports")
        .select(
          "id, uploaded_at, uploaded_by_email, file_name, summary, removed_at, removed_by_email",
        )
        .order("uploaded_at")
        .order("id")
        .range(from, to),
    (upload) => upload.id,
  );
}

// One import's rows: one export is about 1,600. An import's rows never change once stored.
export async function listImportRows(importId: string): Promise<CallSlingImportRow[]> {
  return allPages<CallSlingImportRow>(
    (from, to) =>
      db()
        .from("callsling_import_rows")
        .select("import_id, line, call_id, called_at, row")
        .eq("import_id", importId)
        .order("line")
        .range(from, to),
    (row) => String(row.line),
  );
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
