**Status: complete. Two P2 findings; recommend fixing both before rollout.**

## Spec

1. **P2 — The planned rollout temporarily breaks API tests.**  
   The new [API-check function:48](C:/Users/Anon/Code/Work/leads-dashboard/supabase/functions/callsling-api-check/index.ts:48) writes `api_checked_key_hint`, which only exists after [migration:14](C:/Users/Anon/Code/Work/leads-dashboard/supabase/migrations/20261018040000_callsling_keys_to_secrets.sql:14). Between deployment and migration, a test contacts CallSling but returns 500 when saving its result. A mocked schema check reproduced 500 before migration and 200 afterward. This does not imply webhook downtime.

   **Proposed fix:** add the column before deploying its writer; remove the old credentials and setter after confirming the new functions are deployed.

2. **P2 — Masked hints cannot reliably identify rotated keys.**  
   [API-check:48](C:/Users/Anon/Code/Work/leads-dashboard/supabase/functions/callsling-api-check/index.ts:48) records the display hint, and the [page:235](C:/Users/Anon/Code/Work/leads-dashboard/src/routes/_authed/callsling.tsx:235) uses it to associate results with the current key. Distinct fake keys `ABCDaaaaWXYZ` and `ABCDbbbbWXYZ` both produce `ABCD••••••••WXYZ`. Executing the proposed helper and acceptance logic confirmed that the replacement inherits the earlier key’s accepted state.

   **Proposed fix:** associate results with a separate cryptographic fingerprint or secret version; retain the hint for display.

## Standards

No hard violations of documented repository standards found. One heuristic concern—using a presentation string as credential identity—is the same underlying defect as finding 2.

The new function’s authentication structure is sound on inspection: [keys endpoint:19](C:/Users/Anon/Code/Work/leads-dashboard/supabase/functions/callsling-keys/index.ts:19) calls `auth.getUser(token)` and rejects a missing user before reading secrets. The webhook change replaces the key lookup; raw-body verification and persistence remain unchanged at [webhook:13](C:/Users/Anon/Code/Work/leads-dashboard/supabase/functions/callsling-webhook/index.ts:13).

Full-key secrecy has two limits:

- **Observed code behavior:** [keyHint:17](C:/Users/Anon/Code/Work/leads-dashboard/supabase/functions/_shared/callsling-keys.ts:17) exposes an entire one- or two-character configured value. Valid CallSling key lengths were not established.
- **Conditional, inherited exposure:** [API-check:65](C:/Users/Anon/Code/Work/leads-dashboard/supabase/functions/callsling-api-check/index.ts:65) forwards upstream messages without key redaction. An echoed key could reach stored status and the browser; actual CallSling echo was **not observed**. No new explicit full-key logging was found in the reviewed functions.

**Checks and coverage:** examined all 10 diff files against HEAD `f03c9ff`, the original migration, configuration, and relevant callers. Reconstructed every proposed file in memory and verified its diff blob hash. Six helper assertions and five mocked hints-handler cases passed; rollout and rotation failures were reproduced using fake dependencies. These were focused simulations, not the repository test suite.

**Not checked:** real JWT validation, SQL execution, live secrets, deployment behavior, or production logs. Installed Auth SDK source access was denied. No changes or live requests were made; no browser tabs were opened.

Next, implement the proposed fixes and verify both schema stages before deploying. **Spec: two P2 findings. Standards: one related heuristic concern, no hard violations.**