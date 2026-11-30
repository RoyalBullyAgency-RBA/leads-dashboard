import { objectOf, parse } from "./callsling-api.ts";
import { isRefusal, staffCaller, type WhoIs } from "./staff.ts";

type ApiRowKind = "call" | "text" | "tracking_number" | "company" | "campaign";
export type Feed = "history" | "sync";

export type ApiRow = {
  kind: ApiRowKind;
  callsling_id: string | null;
  feed: Feed;
  read_at: string;
  body: string;
  payload: unknown;
};

export const ENDPOINT_NAMES = [
  "all-calls",
  "all-text",
  "tracking-numbers",
  "all-companies",
  "all-campaigns",
] as const;

export type Endpoint = (typeof ENDPOINT_NAMES)[number];

const ENDPOINTS = {
  "all-calls": { kind: "call", list: "calls", id: "call_id" },
  "all-text": { kind: "text", list: "text", id: "text_id" },
  "tracking-numbers": { kind: "tracking_number", list: "numbers", id: "tracking_number_id" },
  "all-companies": { kind: "company", list: "companies", id: "company_id" },
  "all-campaigns": { kind: "campaign", list: "campaign", id: "campaign_id" },
} as const satisfies Record<Endpoint, { kind: ApiRowKind; list: string; id: string }>;

export function endpointOf(value: unknown): Endpoint | null {
  return ENDPOINT_NAMES.find((name) => name === value) ?? null;
}

export function rowsOfPage({
  endpoint,
  page,
  readAt,
  feed,
}: {
  endpoint: Endpoint;
  page: unknown;
  readAt: string;
  feed: Feed;
}): { rows: ApiRow[] } | { problem: string } {
  const { kind, list, id } = ENDPOINTS[endpoint];
  if (page === undefined) return { problem: "isn't JSON" };
  const fields = objectOf(page);
  if (fields?.["status"] !== "success") {
    return { problem: "isn't a page CallSling answered with success" };
  }
  const rows = objectOf(fields["data"])?.[list];
  if (!Array.isArray(rows)) return { problem: `has no data.${list} list` };
  return {
    rows: rows.map((row: unknown) => ({
      kind,
      callsling_id: idOf(objectOf(row)?.[id]),
      feed,
      read_at: readAt,
      body: JSON.stringify(row),
      payload: withoutNul(row),
    })),
  };
}

// Postgres's jsonb can't hold a NUL. `body` keeps it, so rows are told apart by `body`.
function withoutNul(value: unknown): unknown {
  if (typeof value === "string") return textWithoutNul(value);
  if (Array.isArray(value)) return value.map(withoutNul);
  const fields = objectOf(value);
  if (fields !== null) {
    return Object.fromEntries(
      Object.entries(fields).map(([k, v]) => [textWithoutNul(k), withoutNul(v)]),
    );
  }
  return value;
}

function textWithoutNul(text: string): string {
  return text.replaceAll("\u0000", "�");
}

export type HistoryLoadDeps = {
  whoIs: WhoIs;
  store: (rows: ApiRow[]) => Promise<number>;
};

type PageCount = { endpoint: Endpoint; rows: number; stored: number };

export const MAX_PAGES = 10;

export async function handleHistoryLoad(
  request: Request,
  deps: HistoryLoadDeps,
): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return json(405, { error: "Only POST is accepted" });

  const caller = await staffCaller(request, deps.whoIs);
  if (isRefusal(caller)) return json(caller.status, { error: caller.error });

  let sent: unknown;
  try {
    sent = await request.json();
  } catch {
    return json(400, { error: "The request isn't JSON" });
  }
  const pages = objectOf(sent)?.["pages"];
  if (!Array.isArray(pages) || pages.length === 0) return json(400, { error: "No pages sent" });
  if (pages.length > MAX_PAGES)
    return json(400, { error: `At most ${String(MAX_PAGES)} pages at a time` });

  const read: { endpoint: Endpoint; rows: ApiRow[] }[] = [];
  for (const [i, page] of pages.entries()) {
    const where = `Page ${String(i + 1)}`;
    const fields = objectOf(page);
    if (fields === null) return json(400, { error: `${where} isn't an object` });
    const { endpoint: named, read_at: readAt, body } = fields;
    const endpoint = endpointOf(named);
    if (endpoint === null) return json(400, { error: `${where} names no endpoint the app keeps` });
    if (typeof readAt !== "string" || Number.isNaN(Date.parse(readAt))) {
      return json(400, { error: `${where} has no time it was read` });
    }
    if (typeof body !== "string") return json(400, { error: `${where} has no body` });
    const rows = rowsOfPage({ endpoint, page: parse(body), readAt, feed: "history" });
    if ("problem" in rows) return json(400, { error: `${where} (${endpoint}) ${rows.problem}` });
    read.push({ endpoint, rows: rows.rows });
  }

  // A failure part way is safe to retry: the pages already stored store nothing again.
  const counts: PageCount[] = [];
  for (const { endpoint, rows } of read) {
    try {
      counts.push({
        endpoint,
        rows: rows.length,
        stored: rows.length > 0 ? await deps.store(rows) : 0,
      });
    } catch (cause) {
      return json(500, {
        error: `Page ${String(counts.length + 1)} wasn't stored: ${reasonOf(cause)}`,
        pages: counts,
      });
    }
  }
  return json(200, { pages: counts });
}

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "content-type": "application/json" },
  });
}

function idOf(value: unknown): string | null {
  return typeof value === "number" || (typeof value === "string" && value.trim() !== "")
    ? String(value).trim()
    : null;
}

function reasonOf(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  const message =
    typeof cause === "object" && cause !== null && "message" in cause ? cause.message : undefined;
  return String(message ?? cause);
}
