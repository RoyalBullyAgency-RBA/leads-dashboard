# Ingestion compatibility

Run from the repository root after `bun install`, with Docker and PHP with curl available.
The reference commit in [reference.mjs](./reference.mjs) must be available in the local Git clone.

- `node --test ingestion/parity.test.mjs` compares files and simulated request traces with main, checks the four scheduled jobs and guards against dashboard provider work, polling, new schedules and sync state changes.
- `node --test ingestion/ingestion-review.test.mjs` checks that Vitest collects the mixed edge suite’s webhook, history and throttle cases. Its staff-add helper comes from pinned main only inside the sandbox.
- `node ingestion/main-tests.mjs` loads main’s tests and SQL from Git into a disposable directory under .proof. It uses main’s PGlite and Zod versions there, runs the migration checks, exercises the activity reader during a pause and runs the original service tests against the candidate. Relay traffic stays on loopback.

The candidate relies on main’s existing jobs, database functions, storage and monitoring.
The isolated database has no scheduler or HTTP extension. Never install a second set of timers or replay the reference migrations against a live database.
Live job definitions, observed request volume and recording capture still require passive verification at release.

## Release gate

The last pre-rebuild main is de7057cad03268cd674d2ff89d46beeb83470726.
Keep that Git parent reachable. Its 39 migrations are the historical baseline.
The rehearsal loads them only into PGlite, seeds synthetic accounts, mappings,
recordings, a stored message and a paused cursor, then tests the entire ordered
delta in a transaction and rolls it back. The Auth and storage schemas are
stand-ins. Use the normal repository check for real local Auth and RLS tests.

A Git merge does not authorize a production migration or publication.

1. Keep the existing app serving. Verify the actual schema against the pinned
   baseline, including grants, triggers, function bodies and private storage.
   Stop on drift or a partially applied delta. A missing migration ledger does
   not mean an empty database. Confirm recoverable backups and rehearse on an
   isolated restore with outbound jobs disabled before requesting release.
2. Reconcile the approved staff roster by Auth UUID, verified email, name and
   role with exactly one approved Owner. Do not infer roles or recreate users.
   Snapshot the company, campaign and client ID tuples, history and delivery
   totals, private objects, job definitions and the sync pause and cursor.
3. During an approved maintenance window prevent interactive writes. Apply only
   the reviewed missing delta in timestamp order in one transaction. Never run
   reset, seed, test rows or the historical baseline. Require the existing
   ingestion tables so the isolated bootstrap cannot run. Call public.bridge_staff
   with the approved JSON roster in that same transaction. Verify IDs, access,
   mappings, private storage, unchanged job definitions and sync progress.
   Account for concurrent ingestion. Roll back on any discrepancy before commit.
4. After commit verify existing sign-in, role restrictions, stored history and
   recording access before switching traffic. Observe existing job logs and webhook
   capture passively. Do not trigger a sync, replay requests or add timers.
   Dashboard reads must produce zero provider requests. Preserve the ten-minute
   pause and saved cursor on both 1013 and 1014.
5. For a post-commit failure keep writes closed and withhold the new app. A code
   revert alone cannot restore old grants or staff behavior. Reconcile intervening
   deliveries, recordings and cursor progress with the verified recovery copy
   before any separately approved restore or forward fix. Never overwrite live
   ingestion with a stale snapshot.

## Offline review import

Run `node --test ingestion/reviews.test.mjs` with invented records. Keep all actual files outside Git. In a private Node process import `snapshot` from `ingestion/review.mjs`. Call `snapshot(root)` on the directory containing the seed-v1, mvp and verified folders to check file hashes, evidence and totals in memory. These rows still have private aliases. Never import them directly.

For a separately approved import, supply `snapshot(root, bindings)` with one verified entry per reviewed event. Each entry contains id, at, the original aliases c and p, and the corresponding client UUID and normalized contact in client and contact. Check these against the original export and current company links. Do not guess missing identities. Held events carry no imported transcript or passage.

In a privileged transaction pass the returned JSON array as a bound parameter to `select activity.apply_reviews($1::jsonb)`. Check counts before commit. Replaying identical rows is safe. A conflict aborts the batch. To undo an import delete only its rows from activity.reviewed_events by exact revision in a transaction and recheck the totals. Raw provider records remain unchanged.

For simulations, pass a private state object, one event and an inference callback to `processEvent` in `ingestion/incremental.mjs`. The caller owns persistence and retries. Keep this disconnected from live ingestion pending approval of provider, retention, cost and data sharing.

The optional third argument to `snapshot` supplies per-call voice groups keyed by call ID. Each entry has a recording `sha256` and one integer in `groups` per timed segment. Only matching recordings and lengths qualify. Speaker labels are estimates for display only. Keep voice files outside the repository.
