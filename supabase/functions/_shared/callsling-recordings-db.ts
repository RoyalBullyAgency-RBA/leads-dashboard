// The recordings queue's side of the database and storage (*_callsling_recordings.sql,
// *_callsling_recordings_gone.sql), shared by the recordings step and Health's "Check now", so both
// claim, keep and mark a recording the same way. Deno only: the tests fake RecordingDeps instead.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type { RecordingDeps } from "./callsling-recordings.ts";

const BUCKET = "callsling-recordings";

// Longer than a recordings run, which takes no recording after 80 s; a run the platform cuts off
// lets its recording go when this passes.
const LEASE_SECONDS = 300;
// Each of a recording's two requests; a 20-minute call's WAV is about 20 MB (#65).
const REQUEST_TIMEOUT_MS = 25_000;

// `nowPlease`: "Check now" is handed a waiting recording even inside its retry delay (review 1
// of #120); the download step waits it out.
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
          | { call_id: string; recording_url: string; attempts: number; first_404_at: string | null }[]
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
    fetch: (url) => fetch(url, { redirect: "follow", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }),
    keep: async (callId, audio, contentType) => {
      // Served as "max-age=0, no-cache" (the SDK prefixes "max-age="), not its one-hour default, so
      // no browser or CDN answers a Play without asking Storage's staff check (review 3 F8 of #241).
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

// Records Health's recordings row from the queue (*_callsling_recordings_gone.sql, #99).
export async function recordRecordingsHealth(db: SupabaseClient): Promise<void> {
  const { error } = await db.rpc("record_callsling_recordings_health");
  if (error) throw error;
}
