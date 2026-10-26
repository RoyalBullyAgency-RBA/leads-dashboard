// Health's "Check now" (#100, spec #95): the Health page's button calls this to run the checks on
// the spot. It replaces callsling-api-check (removed with #101). Only signed-in users can call it:
// the gateway's JWT check also passes the project's public key, so the handler checks for a real
// user itself. No call data is kept.
import { createClient } from "npm:@supabase/supabase-js@2";
import { callCallSling, probeRelay, readRelay } from "../_shared/callsling-api.ts";
import { API_KEY_SECRET, SIGNATURE_KEY_SECRET, readSecret } from "../_shared/callsling-keys.ts";
import { recordRecordingsHealth, recordingsQueue } from "../_shared/callsling-recordings-db.ts";
import type { SyncState } from "../_shared/callsling-sync.ts";
import { handleCheckNowRequest } from "../_shared/health-check-now.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// The sync's lease (callsling-sync/index.ts) is far longer than one request; one the platform cuts
// off lets go when it passes.
const LEASE_SECONDS = 60;
const REQUEST_TIMEOUT_MS = 30_000;

type SyncRow = { last_request_at: string | null; paused_until: string | null };

const stateOf = (row: SyncRow | undefined): SyncState => ({
  daily: null,
  dailyReadAt: null,
  lastRequestAt: row?.last_request_at ?? null,
  pausedUntil: row?.paused_until ?? null,
});

async function rpc(name: string, args?: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data;
}

Deno.serve((request) =>
  handleCheckNowRequest(request, {
    signedIn: async (token) => {
      const { data } = await db.auth.getUser(token);
      return Boolean(data.user);
    },
    connection: () => {
      const read = (name: string) => Deno.env.get(name);
      const relay = readRelay(read);
      if ("missing" in relay) return { missing: relay.missing };
      const apiKey = readSecret(read, API_KEY_SECRET);
      // A request that hangs ends as our server not answering.
      const fetch: typeof globalThis.fetch = (url, init) =>
        globalThis.fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      return {
        probe: () => probeRelay({ relay, fetch }),
        call: apiKey ? (endpoint, body) => callCallSling(endpoint, body, { relay, apiKey, fetch }) : null,
        secrets: [apiKey ?? "", relay.secret],
      };
    },
    signatureKeySet: () => readSecret((name) => Deno.env.get(name), SIGNATURE_KEY_SECRET) !== null,
    readSync: async () => {
      const { data, error } = await db.from("callsling_sync").select("last_request_at, paused_until").limit(1);
      if (error) throw error;
      return stateOf((data as SyncRow[] | null)?.[0]);
    },
    claimSync: async () => {
      const rows = (await rpc("claim_callsling_sync", { lease_seconds: LEASE_SECONDS })) as SyncRow[] | null;
      return rows?.[0] ? stateOf(rows[0]) : null;
    },
    releaseSync: async ({ lastRequestAt, pausedUntil }) => {
      const { error } = await db
        .from("callsling_sync")
        .update({ last_request_at: lastRequestAt, paused_until: pausedUntil, running_until: null })
        .eq("id", true);
      if (error) throw error;
    },
    recordings: recordingsQueue(db, { nowPlease: true }),
    recordRecordingsHealth: () => recordRecordingsHealth(db),
    checkDatabase: async () => {
      await rpc("check_callsling_health");
    },
    record: async (results) => {
      await rpc("record_health", { results });
    },
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }),
);
