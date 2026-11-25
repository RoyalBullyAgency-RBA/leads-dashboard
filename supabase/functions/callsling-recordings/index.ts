// The one-time ticket is the credential, so JWT checking is off in supabase/config.toml.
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
