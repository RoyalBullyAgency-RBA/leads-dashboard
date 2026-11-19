// Oak Point HVAC's 2025 calls (#225): reports.royalbully.com's `oakpoint_calls`, copied with the
// Lovable connector, turned into rows for store_new_callsling_calls
// (supabase/migrations/*_oak_point_calls.sql). Each row's `call_data` is the call as CallSling's
// API returned it, kept there as jsonb: it becomes the row's body as JSON text, unchanged, read when
// that app read it (`synced_at`). scripts/build-oak-point-payload.mjs runs it on the copy; the
// tests run it on made-up rows. Plain TypeScript, so Node runs it as is.
import type { ApiRow } from "../supabase/functions/_shared/callsling-rows.ts";

export const OAK_POINT_FEED = "oak-point-copy";

// Oak Point's tracking numbers, as the copy's calls name them, all of company 41994's.
export const OAK_POINT_NUMBERS = ["20170334", "20170912", "20171220", "20171221"];

export type OakPointPayload = {
  // Oldest call first, each call once.
  rows: ApiRow[];
  // Calls per tracking number.
  byNumber: Record<string, number>;
  // The first and last call_date, as CallSling writes it.
  first: string | null;
  last: string | null;
};

// Every row is checked before any is kept, so a copy is never half loaded.
export function oakPointPayload(copy: unknown): OakPointPayload | { problems: string[] } {
  const rows = isObject(copy) ? copy["rows"] : undefined;
  if (!Array.isArray(rows)) return { problems: ["the copy has no rows list"] };

  const problems: string[] = [];
  const calls = new Map<string, { date: string; row: ApiRow }>();
  rows.forEach((row: unknown, i): void => {
    const where = `row ${i + 1}`;
    const call = isObject(row) ? row["call_data"] : undefined;
    if (!isObject(row) || !isObject(call)) {
      problems.push(`${where}: call_data isn't an object`);
      return;
    }
    const callId = idOf(call["call_id"]);
    if (!callId || callId !== idOf(row["call_id"])) {
      problems.push(`${where}: its call_id isn't call_data's`);
      return;
    }
    const readAt = row["synced_at"];
    if (typeof readAt !== "string" || Number.isNaN(Date.parse(readAt))) {
      problems.push(`${where}: synced_at isn't a time`);
      return;
    }
    const number = idOf(call["tracking_number_id"]);
    if (!number || !OAK_POINT_NUMBERS.includes(number)) {
      problems.push(`${where}: tracking number ${number} isn't one of Oak Point's`);
      return;
    }
    if (calls.has(callId)) return;
    calls.set(callId, {
      date: typeof call["call_date"] === "string" ? call["call_date"] : "",
      row: {
        kind: "call",
        callsling_id: callId,
        feed: OAK_POINT_FEED,
        read_at: readAt,
        body: JSON.stringify(call),
        payload: call,
      },
    });
  });
  if (problems.length) return { problems };

  const kept = [...calls.values()].sort((a, b) => a.date.localeCompare(b.date));
  const byNumber: Record<string, number> = {};
  for (const { row } of kept) {
    const number = idOf((row.payload as Record<string, unknown>)["tracking_number_id"])!;
    byNumber[number] = (byNumber[number] ?? 0) + 1;
  }
  return {
    rows: kept.map((c) => c.row),
    byNumber,
    first: kept[0]?.date ?? null,
    last: kept.at(-1)?.date ?? null,
  };
}

function idOf(value: unknown): string | null {
  return typeof value === "number" || (typeof value === "string" && value.trim())
    ? String(value).trim()
    : null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
