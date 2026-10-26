// The recordings download step (#71): the database's timer (*_callsling_recordings_timer.sql) calls
// this every 5 minutes with a one-time ticket, and a run copies the recordings waiting in the queue
// (*_callsling_recordings.sql) into the private bucket `callsling-recordings`. Its credential is the
// ticket, not a user sign-in, so JWT checking is off for it in supabase/config.toml. A recording
// CallSling no longer has is marked gone, and each run records Health's recordings row (#99).
import { createClient } from "npm:@supabase/supabase-js@2";
import { handleRecordingsRequest } from "../_shared/callsling-recordings.ts";
import { recordRecordingsHealth, recordingsQueue } from "../_shared/callsling-recordings-db.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve((request) =>
  handleRecordingsRequest(request, {
    redeem: async (ticket) => {
      const { data, error } = await db.rpc("redeem_callsling_sync_ticket", { ticket });
      if (error) throw error;
      return data === true;
    },
    ...recordingsQueue(db),
    recordHealth: () => recordRecordingsHealth(db),
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }),
);
