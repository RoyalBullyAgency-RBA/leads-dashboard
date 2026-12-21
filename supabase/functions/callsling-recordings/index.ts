// The one-time ticket is the credential, so JWT checking is off in supabase/config.toml.
import { rpc, serviceDb } from "../_shared/service-db.ts";
import { handleRecordingsRequest } from "../_shared/callsling-recordings.ts";
import { recordRecordingsHealth, recordingsQueue } from "../_shared/callsling-recordings-db.ts";

const db = serviceDb();

Deno.serve((request) =>
  handleRecordingsRequest(request, {
    redeem: async (ticket) => (await rpc(db, "redeem_callsling_sync_ticket", { ticket })) === true,
    ...recordingsQueue(db),
    recordHealth: () => recordRecordingsHealth(db),
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }),
);
