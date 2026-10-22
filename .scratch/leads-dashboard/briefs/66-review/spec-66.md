# #66: The CallSling relay on our server

## Parent

#64

## What to build

The relay of ADR 0001: a small script on `server.royalbully.net` that passes the app's CallSling API requests on unchanged, and only those carrying the relay's secret, so the app reaches CallSling from the address CallSling approved. The CallSling page's existing API test goes through it, so Stefan can see the relay work. Health checks are a separate effort.

## Acceptance criteria

- [ ] The relay accepts only POST to a path naming one CallSling API endpoint, and only with the relay secret in a request header. Anything else is refused with the relay's own marker, distinct from CallSling's answers.
- [ ] A good request reaches `https://callsling.com/api/<endpoint>` with its body and API key header unchanged and the relay secret stripped. CallSling's status and body come back unchanged.
- [ ] It stores nothing and logs only the endpoint, status and time, never a body, key or secret. It is served over HTTPS.
- [ ] Black-box tests run the relay locally against a fake CallSling and cover everything above.
- [ ] The relay's code lives in this repo. Sol installs it through WHM Terminal with `--act` and Stefan's written go-ahead, only after Sol's history pull has finished. The relay secret is generated on the server, and Stefan pastes it into Lovable's secrets.
- [ ] The CallSling page's API test calls CallSling through the relay and passes on the live app.
- [ ] `docs/agents/ops-dependencies.md` gains a line for the relay: the server, that CallSling approved its address (Zendesk 14046), and who installs it.


---
# Parent spec #64 (for context)
Part of #12. Decisions: #24 (grilling of 2026-10-21, Stefan). ADR 0001, "CallSling's API is reached through a relay on our WHM server" (#59).

## Problem Statement

The dashboard only knows what CallSling's webhook sends, and the webhook sends only completed calls. It has never sent a text or a busy call, and once it sent `completed`, 25 s for a call CallSling's own portal records as Missed, 0 s (#24). So a Client's view misses real Leads: two of the four texts of 17–20 Oct were from real customers. It also holds nothing from before 17 Oct 2026.

CallSling's API has everything: 1,946 calls back to 2025-10-28 (every number, Inactive included) and 1,222 texts back to 2023. But it answers only from addresses CallSling has approved, and Lovable Cloud has no fixed address. The history is also draining away. Calls go back exactly one year, so CallSling may keep a rolling 12 months, and recordings expire sooner still (219 of 561 transcriptions in Justin's app failed as expired). Nothing has a copy of it: the 20 Oct API test only counted the rows.

When any of the parts in between breaks (our server, CallSling's allowlist, the API key, the rate limit), nothing says so. Stefan finds out by noticing missing calls.

## Solution

- **Our WHM server becomes the app's approved address.** A small relay on `server.royalbully.net` (173.214.169.34, which CallSling approved on 2026-10-20) passes the app's API requests to CallSling unchanged, and only those that carry the relay's secret. It keeps nothing and decides nothing; all the logic lives in the app (ADR 0001).
- **A safety copy first.** Before anything else is built, every call, text, tracking number, company and recording is pulled through the relay into a gitignored folder on Stefan's machine, so nothing more is lost while the rest is built.
- **The app keeps everything itself.** The pulled history is loaded into the app. From then on, every 15 minutes, the app reads the recent calls and texts through the relay and stores each new or changed row exactly as CallSling sent it. Nothing is ever deleted because CallSling dropped it.
- **The webhook stays the fast path** for completed calls. When the webhook and the API describe the same call differently, the API's version is shown, because it matches CallSling's portal. The webhook's version stays in the call's raw record.
- **Texts become Messages** in the text Channel and show in a Client's view next to calls.
- **Every recording is copied into the app's storage** and plays in the call's place in the Lead, with seeking.
- **A Health page** in the agency view shows each dependency's latest check: our server, the relay's secret, CallSling's allowlist, the API key, the rate limit, recording downloads, and the webhook's last delivery. A red mark on Health in the menu shows when one has failed, and "Check now" runs the checks on demand. Each dependency's check is built in the same piece of work that builds the dependency.

The dashboard stays read-only: it contacts nobody and changes nothing in CallSling.

## User Stories

The safety copy

1. As Stefan, I want every call CallSling's API holds pulled before anything else is built, so that no more calls are lost to CallSling's rolling year while the app is being built.
2. As Stefan, I want every text pulled too, back to 2023, so that the text history is kept even though the webhook never sent one.
3. As Stefan, I want every tracking number and company pulled, Active and Inactive, so that each call can later be traced to its Client.
4. As Stefan, I want each recording's audio downloaded in the same pass, so that recordings, which expire first, are kept.
5. As Stefan, I want the copy saved exactly as CallSling sent it, page by page, with when each page was read, so that nothing is changed or lost before the app loads it.
6. As Stefan, I want the copy kept in a gitignored folder on my machine, so that customer data never reaches GitHub.
7. As Stefan, I want the pull to stay under CallSling's rate limit (one request every 10 s), so that it doesn't lock us out for 10 minutes mid-pull.
8. As Stefan, I want the pull to report what it got (calls, texts, numbers, companies, recordings downloaded and failed, total audio size), checked against the 20 Oct counts, so that I know the copy is complete.
9. As Stefan, I want the pull to check `call_date` against every webhook call we already hold, and one winter call against the portal, so that every call's time is read in the right timezone.
10. As Stefan, I want the pull to find out whether a recording link downloads without a CallSling sign-in, so that the plan for storing recordings rests on a fact.
11. As Stefan, I want to type the API key myself at a hidden prompt when the pull runs, so that the key never lands in a file or a log.

The relay

12. As Stefan, I want the app to reach CallSling's API through our WHM server, so that CallSling's allowlist sees the address it approved.
13. As Stefan, I want the relay to pass on only requests carrying its secret, so that nobody else can use our approved address.
14. As Stefan, I want the relay to pass on only requests for CallSling's API, so that it can't be used to reach anything else.
15. As Stefan, I want the relay to keep no data and log no request bodies or keys, so that the server holds nothing worth stealing.
16. As Stefan, I want the relay to hold no logic, so that everything that decides what is fetched and kept lives in the app, where it's tested and versioned.
17. As Stefan, I want the API key kept only in Lovable's secrets, so that a regenerated key is changed in one place.
18. As Stefan, I want to paste the relay secret into Lovable's secrets myself, so that I'm the one who handles tokens.
19. As Stefan, I want the relay's code kept in this repo, and installed by Sol through WHM Terminal only with my written go-ahead, so that nothing changes on our server without me.
20. As Stefan, I want the relay reached over HTTPS, so that the key and the call data aren't readable in transit.
21. As Stefan, I want it written down that CallSling must approve a new address if our server's address changes, so that a server move doesn't silently stop the sync.

The app keeps the history

22. As Stefan, I want the safety copy loaded into the app, so that a Client's view holds calls and texts from before 17 Oct 2026.
23. As Stefan, I want every row the app reads from the API kept exactly as received, the way webhook deliveries are, so that nothing captured is lost to how the app reads it.
24. As Stefan, I want a call or text the app already holds never stored twice, whether it comes from the pull, a later sync or the webhook, so that history isn't duplicated.
25. As Stefan, I want a new version kept when CallSling changes a call (a recording ready, a status changed), so that I can see what changed and when.
26. As Stefan, I want nothing removed when CallSling drops a call, so that the app keeps history CallSling no longer has.
27. As Stefan, I want calls and texts on Inactive numbers kept too, so that lost former Clients' history is kept.
28. As Stefan, I want a call or text whose company isn't linked to a Client to wait in Unassigned, as the webhook's calls do, so that nothing unknown is dropped.
29. As Stefan, I want each call linked to its Client through its tracking number's company, so that companies, not campaigns, decide the Client, and calls from the API (which carry no campaign) still find it.
30. As Stefan, I want companies CallSling lists that the app doesn't have yet to show up on the CallSling page to be linked, so that a new or old company can be given a Client.

Keeping up: the 15-minute sync

31. As Stefan, I want the app to read the recent calls and texts every 15 minutes, so that a text, busy call or missed call shows up within 15 minutes even though the webhook never sends them.
32. As Stefan, I want the sync to re-read recent days, so that a call CallSling updates after it's first read (a recording finishing, a status corrected) is caught.
33. As Stefan, I want the sync to stay under CallSling's rate limit, so that it never locks itself out.
34. As Stefan, I want the sync to refresh the tracking numbers and companies now and then, so that a new tracking number or company is known without anyone typing it in.
35. As Stefan, I want the webhook to keep working as it does, so that a completed call still shows up within seconds.
36. As Stefan, I want the sync to run whether or not anyone has the app open, so that the history keeps growing on quiet days.

When sources disagree

37. As Michael, I want a call shown the way CallSling's portal shows it, so that what I see in the dashboard matches CallSling.
38. As Stefan, I want the API's version of a call to win over the webhook's, with the newest API read winning over older ones, so that one call has one status.
39. As Stefan, I want the webhook's version kept in the call's raw record, so that a disagreement like 43338422 can still be shown to CallSling support.
40. As Stefan, I want a call that only the webhook has so far shown from the webhook until the API has it, so that completed calls aren't held back for the sync.
41. As Stefan, I want each call's raw record to say which feed (webhook, API) each version came from and when, so that I can see where a status came from.
42. As Stefan, I want "Where this comes from" in a Client's view to count the Client's calls and texts per feed, so that each stretch of history is accounted for (#51, story 47).

Texts

43. As Michael, I want a Client's texts shown in its view next to its calls, so that a person who only texted isn't missing.
44. As Michael, I want a text to show who sent it, when, to which number, and what it said, so that I can read the lead without opening CallSling.
45. As Stefan, I want a person's texts and calls grouped into one Lead by their phone number, so that someone who texted and then called is one person.
46. As Stefan, I want a text shown as received, with no reply action, so that the dashboard stays read-only.
47. As Stefan, I want how a person who only texted counts in the headline (Reached, Never reached) settled with me once the pull shows what CallSling's text types are, so that the rule rests on real data.

Recordings

48. As Stefan, I want every recording copied into the app's storage, from the history and from each new call, so that a recording stays after CallSling's copy expires.
49. As Michael, I want a call's recording to play right in the Lead, with a play button and a seek bar, so that I can listen without opening CallSling (#51, story 43).
50. As Stefan, I want the copy kept as CallSling sent it, so that a later transcription effort starts from the original audio.
51. As Stefan, I want a recording that couldn't be copied to say so on the call, and to be retried, so that a temporary failure doesn't lose it.
52. As Stefan, I want recordings readable only by signed-in users, so that customer audio isn't public.

Health

53. As Stefan, I want a Health page in the agency view with one row per dependency, so that when something breaks I can see which part.
54. As Stefan, I want our server's row to say when the relay isn't answering, so that I know the problem is our server.
55. As Stefan, I want the relay-secret row to say when our server refused the app, so that I know Lovable's copy of the secret doesn't match.
56. As Stefan, I want CallSling's allowlist row to say when CallSling refuses our server's address, as it did before 20 Oct, so that I know to contact CallSling.
57. As Stefan, I want the API key row to say when CallSling rejects the key, so that I know a regenerated key wasn't updated in Lovable.
58. As Stefan, I want the rate-limit row to say when CallSling paused us and when the sync will retry, so that a pause isn't mistaken for an outage.
59. As Stefan, I want the recordings row to say when a recording couldn't be downloaded, and how many are waiting, so that I know recordings aren't being kept.
60. As Stefan, I want the webhook row to show its last delivery, as information rather than a failure, so that a quiet day isn't an alarm but a long silence can be spotted.
61. As Stefan, I want each row to show when it was last checked and CallSling's or the server's own message, so that I can quote it to support.
62. As Stefan, I want every sync run to record each dependency's result, so that the page is current without anyone pressing anything.
63. As Stefan, I want a "Check now" button that runs the checks on the spot, so that I can confirm a fix straight away.
64. As Stefan, I want a red mark on Health in the agency menu whenever a dependency's latest check failed, so that I notice it whenever I open the app.
65. As Stefan, I want the Health page to show "last synced at" for the sync itself, so that I can see the history is still growing.
66. As Stefan, I want each later effort (facade email's mail pipe and Resend) to add its own rows, so that one page covers every dependency.
67. As Stefan, I want no email or ClickUp alerts in this effort, so that alerts come later as their own decision.
68. As Stefan, I want the Health page's checks never to show a key or a secret, so that the page is safe to screenshot.
69. As Stefan, I want the CallSling page's old "API test" replaced by the Health checks, so that there's one place to look.

## Implementation Decisions

_Claude's, as implementation, except where attributed to Stefan._

**Order (Stefan).** Five steps, each shipping its own Health rows:

1. Relay, then the safety copy (no database).
2. The app's storage for API rows, and the copy loaded into it.
3. The 15-minute sync.
4. Texts in a Client's view (after #51; replaces #25).
5. Stored recordings and the inline player.

**The relay (ADR 0001).** A single small script on `server.royalbully.net`, served over HTTPS from a subdomain of an account on that server (chosen at install and recorded in the ops dependencies doc). It accepts only POST to a path naming one CallSling API endpoint, and only with the relay secret in a request header. It forwards the body and the API key header unchanged to `https://callsling.com/api/<endpoint>` and returns CallSling's status and body unchanged. It strips its own secret before forwarding, logs nothing but the endpoint, status and time, and stores nothing. It answers its own refusals with a distinct marker, so the app can tell "our server refused" from "CallSling refused". The language is whatever the server already runs without new installs (PHP under cPanel is expected). Installed by Sol through WHM Terminal with `--act`; the relay secret is generated on the server and Stefan pastes it into Lovable's secrets.

**The safety copy.** A script in the repo, run on Stefan's machine, reads through the relay at one request every 10 s and saves every page of `tracking-numbers` (Active and Inactive), `all-companies`, `all-calls` (`all_time`, no tracking number) and `all-text` (`all_time`), raw, each with when it was read. It then downloads each call's recording: the recording link is a page wrapping an audio file, so the script reads the audio source from the page and saves the file under the call's ID. The API key and relay secret are typed at hidden prompts. The output goes to a gitignored folder (`.gitignore` of `*`) under the repo's scratch area, with a report of counts and checks (stories 8–10).

**API rows: one new table, kept as received.** Each row read from the API is stored with its kind (call, text, tracking number, company), CallSling's own ID, which feed read it (safety copy, sync), when it was read, the raw row and the parsed row. A new version is stored only when the row's content differs from the newest stored version of the same kind and ID. Nothing is updated or deleted. The migration check gains the rule webhook deliveries already have: an API row is always stored, whatever its payload. The browser reads it the way it reads deliveries.

**Loading the copy.** A signed-in-only edge function accepts the copy's pages in batches and stores their rows through the same path as the sync, so loading twice changes nothing.

**Companies keyed by CallSling's company ID.** API calls carry a tracking number ID but no campaign or company, and `all-campaigns` returns nothing, so the link to a Client goes tracking number → company → Client. A new migration makes the company ID the key of the CallSling company link. Existing rows get their company ID from `all-companies` by exact company name, and any that don't match are flagged on the CallSling page. Companies that `all-companies` or a tracking number names but the app lacks are added as Not assigned. The tracking-number table records each number's company. A company link set on the CallSling page is never overwritten by a sync.

**The sync module.** The core is plain code with its dependencies passed in (the relay call, storage, the clock, the Health recorder), on the pattern of the webhook handler. That way the edge function and the tests share it. Each run:

- reads `all-calls` and `all-text` for today and yesterday, plus the last 30 days once a day, paged, one request every 10 s;
- reads `tracking-numbers` and `all-companies` once a day;
- stores new or changed rows;
- queues new recordings;
- records one Health result per dependency.

A run stays within an edge function's time limit and resumes where it stopped. On a rate-limit answer it stops and records when to retry.

**What triggers the sync.** A timer inside Lovable Cloud (Postgres's scheduler calling the sync function every 15 minutes) if Lovable Cloud allows one. If not, a cron on our server calls the sync function with its own secret every 15 minutes. That cron only says "run now"; all logic stays in the app.

**Messages from both feeds.** The existing reading of deliveries into Messages becomes a reading of deliveries and API rows together:

- One Message per call ID, or per text ID.
- The shown version is the newest API version if there is one, else the newest webhook delivery (Stefan: the API wins).
- Every other version stays in the Message's raw record, labelled by feed and time.
- API calls' `call_date` has no timezone and is read as US Eastern, confirmed by the safety copy's checks. The webhook's Unix timestamp is used where there is one.
- Texts become Messages in the text Channel: sender number, tracking number, time, body, and CallSling's text type.
- A Lead groups a person's calls and texts by phone number (E.164), as #51's Leads module does.

**Texts in a Client's view (step 4).** #51's view lists texts with calls, shows a text's body in the Lead, and counts texts per feed in "Where this comes from". How a person who only texted counts in the headline is settled with Stefan from the safety copy's text types before this step is built.

**Recordings (step 5).**

- A private storage bucket readable by signed-in users holds each recording under its call's ID, kept as downloaded.
- The sync queues each new call with a recording link, and a recording step downloads it. A failure is retried on later runs and recorded in Health.
- The safety copy's recordings are uploaded in step 2.
- The Lead's recording slot (#51) plays the stored copy with a seekable player. Until a call's copy exists, the slot keeps #51's "Open recording in CallSling".
- If the safety copy shows that recording links need a CallSling sign-in, the download goes through the relay with the same rules, and the spec's recordings step is adjusted before it's built.

**Health.**

- One table holds each dependency's latest result (dependency, checked at, ok or failed or info, message, and next retry where there is one), written by every sync run and by "Check now". The browser reads it.
- The CallSling rows are: our server, relay secret, CallSling's allowlist, API key, rate limit, recordings, webhook (info only), plus the sync's last run. Each answer maps to its row: no answer or a timeout means our server; the relay's own refusal means the relay secret; 403 "server IP is not authorized" means the allowlist; code 1001 means the key; codes 1013/1014 mean the rate limit.
- The page lives in the agency view, beside Clients and the CallSling page. The menu shows a red mark when any row's latest result failed.
- "Check now" calls a signed-in-only function that runs one light request per CallSling dependency. It replaces the CallSling page's API test and its function.
- Messages are CallSling's or the server's own, with keys and secrets redacted, as the API test does today.

**Ops dependency.** The relay runs on royal-bully-ops' server, so the ops dependencies doc gains a line for it: the server, its address as approved by CallSling (Zendesk 14046), and who installs it.

## Testing Decisions

A good test checks what the module does from outside (what's stored, what's shown, what Health says), never how it does it. CallSling and the relay are faked at the boundary; no test uses real call data or reaches CallSling.

- **The sync module** (vitest): a fake relay serving made-up CallSling pages. Cases:
  - all pages are read, paced;
  - a row already held isn't stored again, and a changed row stores a new version;
  - nothing is deleted when a row disappears;
  - Inactive numbers' rows are kept;
  - each failure (no answer, relay refusal, 403 allowlist, 1001, 1013/1014) stops or continues as designed and records the right Health row and message, with no key in it;
  - a run resumes after a time limit;
  - recordings are queued, and a failed download is retried.

  Prior art: the webhook handler's tests, whose dependencies are passed in and faked.
- **Messages from both feeds** (vitest): made-up deliveries and API rows. Cases:
  - one Message per call or text ID;
  - the API wins over the webhook, and the newest API read wins;
  - other versions are kept and labelled;
  - the timezone is read correctly;
  - texts become text Messages;
  - Client linking goes through tracking number → company, with Unassigned when unlinked;
  - a person's calls and texts make one Lead.

  Prior art: `messages.test.ts`, `routing.test.ts`, the fixtures of made-up deliveries.
- **The relay** (black box): run locally against a fake CallSling. Cases: a missing or wrong secret is refused with the relay's marker; a non-API path and a non-POST are refused; a good request reaches the fake with its body and key header unchanged and the secret stripped; CallSling's status and body come back unchanged; nothing is written to disk. This is the one new seam, since the relay is the only code that runs outside the app.
- **Migrations**: the migration check's new rule (an API row is always stored), plus row-level security and no anon grants on the new tables, as today.
- **Pages** (Playwright, fake backend):
  - the Health page's rows, the red mark and "Check now";
  - a Client's view showing API calls, texts, the shown version and the per-feed counts;
  - the recording player on a stored copy.

  Prior art: `e2e/callsling.spec.ts` and its fake backend.
- **The safety copy** is checked by its own report against the 20 Oct counts (1,946 calls, 1,222 texts, 43 numbers, 23 companies), not by unit tests; it runs once.

## Out of Scope

- **Transcription** (Stefan): its own effort, once recordings are kept. The Lead's "From the calls" slot stays empty.
- **Alerts** by email or ClickUp (Stefan): later, once facade email brings Resend.
- **Health rows for other dependencies:** each effort adds its own (facade email's pipe and Resend in #52's work).
- **Anything that writes to CallSling:** calls, texts, blocking, webhook settings. The dashboard stays read-only.
- **Moving the relay to another host,** or a paid fixed-IP service: not needed while our server's address is approved.
- **Changing CallSling's webhook settings** or answering support: Zendesk 14046 continues on its own. Its answer may flip which version wins (one rule) or slow the sync; nothing here waits on it.
- **Importing from Justin's app** (Stefan, 2026-10-18): everything is read from CallSling.
- **Changing #51's layout** beyond adding texts, per-feed counts and the player.

## Further Notes

- **Facts behind it:** `.scratch/leads-dashboard/research/callsling-api-2026-10-20.md` (counts, fields, rate limit, ID match with the export); #24 (webhook gaps, the 43338422 disagreement, CallSling's approval of 173.214.169.34).
- **Open with CallSling (Zendesk 14046):** why texts and busy calls aren't sent by webhook, and which status to trust. If they say the webhook is right, the "API wins" rule flips.
- **Risks:** if our server's address changes, CallSling must approve the new one (the allowlist row shows it). If CallSling keeps a rolling year, every day before the safety copy loses about five calls and more recordings, so step 1 goes first. The rate limit's real window is unknown; 10 s pacing was clean over 37 requests.
- **Overlaps:** #51 is building the Client view now, so step 4 waits on it. #52's ticket 4 asks whether Home Base is CallSling's "North Dallas Roofing"; the company list from the safety copy can answer it.
- **Unverified until the safety copy:** the timezone of `call_date` for winter calls (Eastern standard time, Nov 2025 to Mar 2026), whether recording links need a sign-in, the total audio size, and what values the text type takes.

**2026-10-21, changes since this spec (Stefan):**

- **Health is its own effort:** #72. Stories 53–69 and the Health parts of the implementation move there. Until then the CallSling page keeps its API test (through the relay) and shows the sync's last run.
- **The safety copy is being made now, on our server, by Sol** (read-only API calls, writing only to `/root/callsling-history-2026-10-21`), instead of through the relay from Stefan's machine. Brief: `.scratch/leads-dashboard/briefs/callsling-history-pull-2026-10-21/` (local). So the relay no longer blocks the copy.

Tickets, in order: #65 check the copy and bring it home · #66 relay · #67 companies by company ID · #68 history in the app · #69 15-minute sync · #70 texts in the view · #71 recordings kept and played. Blocking edges are set; #68, #70 and #71 also wait on #51.
**2026-10-21 (~18:07–18:14 UTC): CallSling history pulled, raw, on our server** (`/root/callsling-history-2026-10-21`, Claude in Chrome in WHM Terminal; Stefan typed the key at a hidden prompt; key cleared after).

Every endpoint complete, one request every 10 s, no rate-limit errors:

- tracking numbers 43 · companies 23 · **campaigns 24** (returned 0 on 20 Oct) · blocked numbers 11 · statistics 1 page
- **calls 1,947** (1,947 distinct IDs), 2025-10-28 09:42:10 to 2026-10-20 11:14:58. The oldest call is the same as on 20 Oct, so nothing dropped off overnight.
- **texts 1,222** (1,222 distinct IDs). `text_type` is `Incoming` for all of them: the API holds no replies, so a text-only person can't be "reached" by text.
- call_status: completed 1,214 · no-answer 234 · Missed 255 · busy 68 · failed 24 · empty 141 · Recording 10 · recording 1
- 1,200 calls have a recording link, 1,808 minutes, about 1.74 GB estimated.

**Recordings:** the newest call's recording downloads with no sign-in (WAV, `audio/x-wav`). The 33 oldest (Oct 2025) are already gone from CallSling's storage (page 200, audio 404). The download is running in the background on the server and keeps every recording still available; results in `recordings.log` and `recordings-manifest.jsonl` there.

Next: #65 brings the copy home and checks it.

