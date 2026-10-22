// The recordings download step (#71): the database's timer (*_callsling_recordings_timer.sql) calls
// this every 5 minutes with a one-time ticket, and a run copies the recordings waiting in the queue
// (*_callsling_recordings.sql) into the private bucket `callsling-recordings`. Its credential is the
// ticket, not a user sign-in, so JWT checking is off for it in supabase/config.toml.
import { createClient } from "npm:@supabase/supabase-js@2";
import { handleRecordingsRequest } from "../_shared/callsling-recordings.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const BUCKET = "callsling-recordings";

// Longer than a run, which takes no recording after 80 s; a run the platform cuts off lets its
// recording go when this passes.
const LEASE_SECONDS = 300;
// Each of a recording's two requests; a 20-minute call's WAV is about 20 MB (#65).
const REQUEST_TIMEOUT_MS = 25_000;

async function update(callId: string, columns: Record<string, unknown>): Promise<void> {
  const { error } = await db.from("callsling_recordings").update(columns).eq("call_id", callId);
  if (error) throw error;
}

Deno.serve((request) =>
  handleRecordingsRequest(request, {
    redeem: async (ticket) => {
      const { data, error } = await db.rpc("redeem_callsling_sync_ticket", { ticket });
      if (error) throw error;
      return data === true;
    },
    claim: async () => {
      const { data, error } = await db.rpc("claim_callsling_recording", { lease_seconds: LEASE_SECONDS });
      if (error) throw error;
      const row = (data as { call_id: string; recording_url: string }[] | null)?.[0];
      return row ? { callId: row.call_id, recordingUrl: row.recording_url } : null;
    },
    fetch: (url) => fetch(url, { redirect: "follow", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }),
    keep: async (callId, audio, contentType) => {
      const { error } = await db.storage.from(BUCKET).upload(callId, audio, { contentType, upsert: true });
      if (error) throw error;
    },
    stored: (callId, { bytes, contentType }) =>
      update(callId, {
        stored_at: new Date().toISOString(),
        bytes,
        content_type: contentType,
        last_error: null,
        claimed_until: null,
      }),
    failed: (callId, reason) => update(callId, { last_error: reason, claimed_until: null }),
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }),
);
