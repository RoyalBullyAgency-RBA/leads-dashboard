// The gateway's JWT check also passes the project's public key, so the handler checks the caller.
import { rpc, serviceDb } from "../_shared/service-db.ts";
import { firstRowOf, textOrNullIn, type Row } from "../_shared/rows.ts";
import { callCallSling, probeRelay, readRelay } from "../_shared/callsling-api.ts";
import { API_KEY_SECRET, SIGNATURE_KEY_SECRET, readSecret } from "../_shared/callsling-keys.ts";
import { recordRecordingsHealth, recordingsQueue } from "../_shared/callsling-recordings-db.ts";
import { handleCheckNowRequest, type SyncTimes } from "../_shared/health-check-now.ts";
import { whoIs } from "../_shared/staff-db.ts";

const db = serviceDb();

// The sync's lease (callsling-sync/index.ts) is far longer than one request; one the platform cuts
// off lets go when it passes.
const LEASE_SECONDS = 60;
const REQUEST_TIMEOUT_MS = 30_000;

const timesOf = (row: Row): SyncTimes => ({
  lastRequestAt: textOrNullIn(row, "last_request_at"),
  pausedUntil: textOrNullIn(row, "paused_until"),
});

Deno.serve((request) =>
  handleCheckNowRequest(request, {
    whoIs: whoIs(db),
    connection: () => {
      const read = (name: string) => Deno.env.get(name);
      const relay = readRelay(read);
      if ("missing" in relay) return { missing: relay.missing };
      const apiKey = readSecret(read, API_KEY_SECRET);
      const fetch: typeof globalThis.fetch = (url, init) =>
        globalThis.fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      return {
        probe: () => probeRelay({ relay, fetch }),
        call:
          apiKey !== null
            ? (endpoint, body) => callCallSling(endpoint, body, { relay, apiKey, fetch })
            : null,
        secrets: [apiKey ?? "", relay.secret],
      };
    },
    signatureKeySet: () => readSecret((name) => Deno.env.get(name), SIGNATURE_KEY_SECRET) !== null,
    readSync: async () => {
      const { data, error } = await db
        .from("callsling_sync")
        .select("last_request_at, paused_until")
        .limit(1);
      if (error) throw error;
      const row = firstRowOf(data);
      return row ? timesOf(row) : { lastRequestAt: null, pausedUntil: null };
    },
    claimSync: async () => {
      const row = firstRowOf(
        await rpc(db, "claim_callsling_sync", { lease_seconds: LEASE_SECONDS }),
      );
      return row ? timesOf(row) : null;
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
      await rpc(db, "check_callsling_health");
    },
    record: async (results) => {
      await rpc(db, "record_health", { results });
    },
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }),
);
