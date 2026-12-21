# Ingestion compatibility

Run from the repository root after `bun install`, with Docker and PHP with curl available.
The reference commit in [reference.mjs](./reference.mjs) must be available in the local Git clone.

- `node --test ingestion/parity.test.mjs` compares files and simulated request traces with main, checks the four scheduled jobs and guards against dashboard provider work, polling, new schedules and sync state changes.
- `node --test ingestion/ingestion-review.test.mjs` checks that Vitest collects the mixed edge suite’s webhook, history and throttle cases. Its staff-add helper comes from pinned main only inside the sandbox.
- `node ingestion/main-tests.mjs` loads main’s tests and SQL from Git into a disposable directory under .proof. It uses main’s PGlite and Zod versions there, runs the migration checks, exercises the activity reader during a pause and runs the original service tests against the candidate. Relay traffic stays on loopback.

The candidate relies on main’s existing jobs, database functions, storage and monitoring.
The isolated database has no scheduler or HTTP extension. Never install a second set of timers or replay the reference migrations against a live database.
Live job definitions, observed request volume and recording capture still require passive verification at release.
