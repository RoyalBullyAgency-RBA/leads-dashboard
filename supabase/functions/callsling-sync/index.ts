// The one-time ticket is the credential, so JWT checking is off in supabase/config.toml.
import { rpc, serviceDb } from "../_shared/service-db.ts";
import { callCallSling, readRelay } from "../_shared/callsling-api.ts";
import { API_KEY_SECRET, SIGNATURE_KEY_SECRET, readSecret } from "../_shared/callsling-keys.ts";
import { handleSyncRequest, syncColumnsOf, syncStateOf } from "../_shared/callsling-sync.ts";
import { firstRowOf } from "../_shared/rows.ts";

const db = serviceDb();

// Longer than a run, which starts no request after 90 s and gives each one 30 s; a run the
// platform cuts off lets go when it passes.
const LEASE_SECONDS = 300;
const REQUEST_TIMEOUT_MS = 30_000;

async function update(columns: Record<string, unknown>): Promise<void> {
  const { error } = await db.from("callsling_sync").update(columns).eq("id", true);
  if (error) throw error;
}

Deno.serve((request) =>
  handleSyncRequest(request, {
    redeem: async (ticket) => (await rpc(db, "redeem_callsling_sync_ticket", { ticket })) === true,
    claim: async () => {
      const row = firstRowOf(
        await rpc(db, "claim_callsling_sync", { lease_seconds: LEASE_SECONDS }),
      );
      return row ? syncStateOf(row) : null;
    },
    relay: () => {
      const read = (name: string) => Deno.env.get(name);
      const apiKey = readSecret(read, API_KEY_SECRET);
      if (apiKey === null)
        return {
          missing: `No API key set in Lovable yet (secret ${API_KEY_SECRET})`,
          link: "api-key",
        };
      const relay = readRelay(read);
      if ("missing" in relay) return { missing: relay.missing, link: "relay-secret" };
      return {
        call: (endpoint, body) =>
          callCallSling(endpoint, body, {
            relay,
            apiKey,
            fetch: (url, init) =>
              fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }),
          }),
        secrets: [apiKey, relay.secret],
      };
    },
    store: async (rows) => Number(await rpc(db, "store_callsling_api_rows", { rows })),
    save: (state) => update(syncColumnsOf(state)),
    finish: (state, result) =>
      update({
        ...syncColumnsOf(state),
        running_until: null,
        last_run_started_at: result.startedAt,
        last_run_ended_at: new Date().toISOString(),
        last_run_outcome: result.outcome,
        last_run_message: result.message,
        last_run_requests: result.requests,
        last_run_rows: result.rows,
        last_run_stored: result.stored,
      }),
    signatureKeySet: () => readSecret((name) => Deno.env.get(name), SIGNATURE_KEY_SECRET) !== null,
    record: async (results) => {
      const { error } = await db.rpc("record_health", { results });
      if (error) throw error;
    },
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }),
);
