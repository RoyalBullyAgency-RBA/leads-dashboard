import { parse } from "./callsling-api.ts";
import { isRefusal, staffCaller, type WhoIs } from "./staff.ts";

export type ApiRowKind = "call" | "text" | "tracking_number" | "company" | "campaign";
export type Feed = "history" | "sync";

export type ApiRow = {
  kind: ApiRowKind;
  callsling_id: string | null;
  feed: Feed;
  read_at: string;
  body: string;
  payload: unknown;
};

export const ENDPOINTS = {
  "all-calls": { kind: "call", list: "calls", id: "call_id" },
  "all-text": { kind: "text", list: "text", id: "text_id" },
  "tracking-numbers": { kind: "tracking_number", list: "numbers", id: "tracking_number_id" },
  "all-companies": { kind: "company", list: "companies", id: "company_id" },
  "all-campaigns": { kind: "campaign", list: "campaign", id: "campaign_id" },
} as const satisfies Record<string, { kind: ApiRowKind; list: string; id: string }>;

export type Endpoint = keyof typeof ENDPOINTS;

export function isEndpoint(value: unknown): value is Endpoint {
  return typeof value === "string" && Object.hasOwn(ENDPOINTS, value);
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
  if (!isObject(page) || page["status"] !== "success") {
    return { problem: "isn't a page CallSling answered with success" };
  }
  const data = page["data"];
  const rows = isObject(data) ? data[list] : undefined;
  if (!Array.isArray(rows)) return { problem: `has no data.${list} list` };
  return {
    rows: rows.map((row: unknown) => ({
      kind,
      callsling_id: isObject(row) ? idOf(row[id]) : null,
      feed,
      read_at: readAt,
      body: JSON.stringify(row),
      payload: withoutNul(row),
    })),
  };
}

// Postgres's jsonb can't hold a NUL. `body` keeps it, so rows are told apart by `body`.
function withoutNul(value: unknown): unknown {
  if (typeof value === "string") return value.replaceAll("\u0000", "�");
  if (Array.isArray(value)) return value.map(withoutNul);
  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [withoutNul(k) as string, withoutNul(v)]),
    );
  }
  return value;
}

export type HistoryLoadDeps = {
  whoIs: WhoIs;
  store: (rows: ApiRow[]) => Promise<number>;
};

export type PageCount = { endpoint: Endpoint; rows: number; stored: number };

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
  const pages = isObject(sent) ? sent["pages"] : undefined;
  if (!Array.isArray(pages) || pages.length === 0) return json(400, { error: "No pages sent" });
  if (pages.length > MAX_PAGES) return json(400, { error: `At most ${MAX_PAGES} pages at a time` });

  const read: { endpoint: Endpoint; rows: ApiRow[] }[] = [];
  for (const [i, page] of pages.entries()) {
    const where = `Page ${i + 1}`;
    if (!isObject(page)) return json(400, { error: `${where} isn't an object` });
    const { endpoint, read_at: readAt, body } = page;
    if (!isEndpoint(endpoint))
      return json(400, { error: `${where} names no endpoint the app keeps` });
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
        stored: rows.length ? await deps.store(rows) : 0,
      });
    } catch (cause) {
      const reason =
        cause instanceof Error
          ? cause.message
          : String((cause as { message?: unknown })?.message ?? cause);
      return json(500, {
        error: `Page ${counts.length + 1} wasn't stored: ${reason}`,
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
  return typeof value === "number" || (typeof value === "string" && value.trim())
    ? String(value).trim()
    : null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
