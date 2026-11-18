// The 15-minute CallSling sync (#69): the database's timer (*_callsling_sync_timer.sql) calls this
// with a one-time ticket, and a run reads the recent calls and texts through the relay on our
// server (_shared/callsling-api.ts) and stores them as received. Its credential is the ticket, not a user sign-in,
// so JWT checking is off for it in supabase/config.toml. Each run records Health's CallSling chain
// and signature-key rows (#98).
import { createClient } from "npm:@supabase/supabase-js@2";
import { callCallSling, readRelay } from "../_shared/callsling-api.ts";
import { API_KEY_SECRET, SIGNATURE_KEY_SECRET, readSecret } from "../_shared/callsling-keys.ts";
import { handleSyncRequest, type SyncState } from "../_shared/callsling-sync.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Longer than a run, which starts no request after 90 s and gives each one 30 s; a run the
// platform cuts off lets go when it passes.
const LEASE_SECONDS = 300;
const REQUEST_TIMEOUT_MS = 30_000;

type SyncRow = {
  recent_cycle: SyncState["recent"];
  daily_cycle: SyncState["daily"];
  daily_first: boolean;
  daily_read_at: string | null;
  last_request_at: string | null;
  paused_until: string | null;
};

const columnsOf = (state: SyncState) => ({
  recent_cycle: state.recent,
  daily_cycle: state.daily,
  daily_first: state.dailyFirst,
  daily_read_at: state.dailyReadAt,
  last_request_at: state.lastRequestAt,
  paused_until: state.pausedUntil,
});

async function update(columns: Record<string, unknown>): Promise<void> {
  const { error } = await db.from("callsling_sync").update(columns).eq("id", true);
  if (error) throw error;
}

Deno.serve((request) =>
  handleSyncRequest(request, {
    redeem: async (ticket) => {
      const { data, error } = await db.rpc("redeem_callsling_sync_ticket", { ticket });
      if (error) throw error;
      return data === true;
    },
    claim: async () => {
      const { data, error } = await db.rpc("claim_callsling_sync", { lease_seconds: LEASE_SECONDS });
      if (error) throw error;
      const row = (data as SyncRow[] | null)?.[0];
      if (!row) return null;
      return {
        recent: row.recent_cycle,
        daily: row.daily_cycle,
        dailyFirst: row.daily_first,
        dailyReadAt: row.daily_read_at,
        lastRequestAt: row.last_request_at,
        pausedUntil: row.paused_until,
      };
    },
    relay: () => {
      const read = (name: string) => Deno.env.get(name);
      const apiKey = readSecret(read, API_KEY_SECRET);
      if (!apiKey) return { missing: `No API key set in Lovable yet (secret ${API_KEY_SECRET})`, link: "api-key" };
      const relay = readRelay(read);
      if ("missing" in relay) return { missing: relay.missing, link: "relay-secret" };
      return {
        // A request that hangs ends as our server not answering, inside the run's time.
        call: (endpoint, body) =>
          callCallSling(endpoint, body, {
            relay,
            apiKey,
            fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }),
          }),
        secrets: [apiKey, relay.secret],
      };
    },
    store: async (rows) => {
      const { data, error } = await db.rpc("store_callsling_api_rows", { rows });
      if (error) throw error;
      return Number(data);
    },
    save: (state) => update(columnsOf(state)),
    finish: (state, result) =>
      update({
        ...columnsOf(state),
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
