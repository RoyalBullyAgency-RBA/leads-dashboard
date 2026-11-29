// Deno only: the tests fake RecordingDeps.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type { RecordingDeps } from "./callsling-recordings.ts";

const BUCKET = "callsling-recordings";

// Longer than a recordings run, which takes no recording after 80 s; a run the platform cuts off
// lets its recording go when this passes.
const LEASE_SECONDS = 300;
const REQUEST_TIMEOUT_MS = 25_000;

export function recordingsQueue(
  db: SupabaseClient,
  { nowPlease = false } = {},
): Omit<RecordingDeps, "now" | "sleep"> {
  async function update(callId: string, columns: Record<string, unknown>): Promise<void> {
    const { error } = await db.from("callsling_recordings").update(columns).eq("call_id", callId);
    if (error) throw error;
  }

  return {
    claim: async () => {
      const { data, error } = await db.rpc("claim_callsling_recording", {
        lease_seconds: LEASE_SECONDS,
        now_please: nowPlease,
      });
      if (error) throw error;
      const row = (
        data as
          | {
              call_id: string;
              recording_url: string;
              attempts: number;
              first_404_at: string | null;
            }[]
          | null
      )?.[0];
      return row
        ? {
            callId: row.call_id,
            recordingUrl: row.recording_url,
            attempts: row.attempts,
            firstNotFoundAt: row.first_404_at,
          }
        : null;
    },
    fetch: (url) =>
      fetch(url, { redirect: "follow", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }),
    keep: async (callId, audio, contentType) => {
      // The SDK prefixes "max-age=". Uncached, so every Play reaches Storage's staff check.
      const { error } = await db.storage
        .from(BUCKET)
        .upload(callId, audio, { contentType, upsert: true, cacheControl: "0, no-cache" });
      if (error) throw error;
    },
    stored: (callId, { bytes, contentType }) =>
      update(callId, {
        stored_at: new Date().toISOString(),
        bytes,
        content_type: contentType,
        last_error: null,
        first_404_at: null,
        claimed_until: null,
      }),
    failed: (callId, reason, { firstNotFoundAt, gone }) =>
      update(callId, {
        last_error: reason,
        first_404_at: firstNotFoundAt,
        gone_at: gone ? new Date().toISOString() : null,
        claimed_until: null,
      }),
  };
}

export async function recordRecordingsHealth(db: SupabaseClient): Promise<void> {
  const { error } = await db.rpc("record_callsling_recordings_health");
  if (error) throw error;
}
