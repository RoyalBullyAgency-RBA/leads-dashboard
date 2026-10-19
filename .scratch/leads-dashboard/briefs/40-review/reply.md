**Status: partial.** Code review completed for `8212f9a…d9ff1e8`. Spec compliance remains unverified: `gh issue view` failed for #40/#42/#43/#44 because network access was blocked; Chrome showed a signed-out GitHub 404. The tab was closed.

All line references below point to the reviewed commit.

**Findings**

1. **P2 — Older live imports disappear after 1,000 imports.**  
   [callsling.ts:198](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/blob/d9ff1e82156e312ab79d3eca5e7b96f635971d62/src/lib/callsling.ts#L198) fetches import history without paging. One old live import followed by 1,000 newer imports—even removed ones—puts that live import outside the response. Its unique calls disappear from views, while server dedupe can still report them as “already here.” An in-memory probe reproduced the omission.  
   **Proposed fix:** page history with stable ordering by `uploaded_at` and `id`.

2. **P2 — Ambiguous campaign names can assign calls to the wrong Client.**  
   [messages.ts:208](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/blob/d9ff1e82156e312ab79d3eca5e7b96f635971d62/src/lib/messages.ts#L208) builds a map keyed only by campaign name. Given two campaigns named `Main`, linked to different Clients, an imported `Main` call goes to whichever campaign the map retains. The synthetic probe routed it to the second Client rather than Unassigned.  
   **Proposed fix:** detect ambiguous names and leave those calls Unassigned until explicitly resolved. I did not establish that duplicate names exist in current account data.

3. **P2 — Broken CSV quoting can silently absorb another call.**  
   [callsling-import.ts:334](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/blob/d9ff1e82156e312ab79d3eca5e7b96f635971d62/supabase/functions/_shared/callsling-import.ts#L334) finishes parsing without checking for an unclosed quoted field. An unclosed Notes quote followed by another ordinary row with Location `TX` produced one readable, 11-column record: call 2 became part of call 1’s Notes. The handler consequently reports one row and omits call 2 from Messages. The original file remains stored.  
   **Proposed fix:** validate CSV quoting and reject malformed files with the starting line identified.

4. **P3 — A nonexistent Eastern time becomes a different wall-clock time.**  
   [callsling-import.ts:265](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/blob/d9ff1e82156e312ab79d3eca5e7b96f635971d62/supabase/functions/_shared/callsling-import.ts#L265) accepts `08-Mar-2026 02:30` as `2026-03-08T07:30Z`, which converts back to **03:30 Eastern**. That input time never occurred.  
   **Proposed fix:** mark the row unreadable instead of fabricating an instant. This concerns invalid input; I found no evidence that CallSling exports such times.

**The two known points**

- **Company naming:** I would keep company as the primary name, but restore a secondary campaign label when multiple campaigns share it. [Client view:76](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/blob/d9ff1e82156e312ab79d3eca5e7b96f635971d62/src/routes/_authed/clients/%24clientId/index.tsx#L76) removes that distinction from call rows. Campaign information survives in raw details and Channels, so this is reduced usability, not lost data. Whether the distinction is required needs your decision and Q15’s actual text.

- **Source mismatch:** I recommend fixing this; it has **P2 filtering impact**. [messages.ts:262](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/blob/d9ff1e82156e312ab79d3eca5e7b96f635971d62/src/lib/messages.ts#L262) supplies no tracking ID, while [routing.ts:105](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/blob/d9ff1e82156e312ab79d3eca5e7b96f635971d62/src/lib/routing.ts#L105) resolves labels only by ID. In the probe, importing one of two `Google Organic` webhook calls split the group into one labelled call and one raw-number call; the existing label filter then excluded the imported call. **Proposed fix:** resolve saved labels through normalized phone numbers for imports, while continuing to ignore the CSV’s Source column. Whether #40 explicitly accepts this split remains unknown.

**Tests and checks**

- The paging test has a real blind spot: [imported-calls.spec.ts:107](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/blob/d9ff1e82156e312ab79d3eca5e7b96f635971d62/e2e/imported-calls.spec.ts#L107) could pass with pagination removed because [fake-backend.ts:318](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/blob/d9ff1e82156e312ab79d3eca5e7b96f635971d62/e2e/fake-backend.ts#L318) returns every row when no limit is supplied. **Proposed, not run:** impose the 1,000-row cap in the fake, assert a second request, and cover 1,001 imports.
- No new security defect found by inspection: both tables enable RLS; authenticated access is SELECT-only; PUBLIC/anon/authenticated cannot execute either RPC; the edge function verifies the actual user before uploading or removing.
- Atomic import storage and conditional soft removal look correct. Probes preserved overlapping live-import and webhook calls, deduped the same call, grouped identical imported versions, and retained earlier versions.
- Nine date assertions passed, covering winter, summer, DST boundaries and an invalid calendar date. Call-ID extraction accepted CallSling’s recording URL and rejected unrelated/lookalike hosts.
- The actual row reader retrieved all 1,005 synthetic rows through two requests.

These were **in-memory probes of extracted branch functions with TypeScript annotations removed**, not the repository test suite. No build, full tests, live ACL checks or database calls were run. The 22 changed text files and relevant existing rules/schema were examined; the 15 screenshot artifacts were not visually reviewed. No files or account data were changed.

**Next step:** obtain the four issue bodies, settle campaign visibility and Source grouping, then address the confirmed defects. Current production occurrence of the synthetic failure cases remains unknown.