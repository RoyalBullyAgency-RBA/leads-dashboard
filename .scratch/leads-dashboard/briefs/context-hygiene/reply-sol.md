**Status: complete.** Read-only review; nothing changed and no browser tabs opened.

Keep the repos separate. Make dashboard issues the source for dashboard priorities and decisions, and consult ops through narrowly described dependencies. The problem is a combination of **overbroad context routing, stale summaries, and decisions missing from durable records**. Removing every ops reference would lose useful evidence without fixing the other two problems.

Issue references below describe the supplied [2026-10-17 snapshot](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/briefs/context-hygiene/sources/issues-2026-10-17.json), not a live GitHub check.

**What caused the failure**

- **The entry point encourages unnecessary traversal.** [AGENTS.md:22](C:/Users/Anon/Code/Work/leads-dashboard/AGENTS.md:22) sends readers directly into ops’ origin ticket, systems directory, email specification, audit and glossary, without stating when each is needed. Its “what the client sites do today” description overstates the audit’s freshness. Line 38 is administrative rollout provenance; it supplies no reason to inspect operational backlogs.
- **The agent expanded the scope itself.** The original request’s “items per effort, maybe” left some ambiguity. Nevertheless, the agent immediately chose to inspect ops’ open efforts, scanned ticket headers across `.scratch/*/issues/`, and included unrelated work. It also truncated issue bodies to 1,800 characters and latest comments to 1,500 characters. Those actions are recorded in the [incident transcript:24](C:/Users/Anon/.claude/projects/c--Users-Anon-Code-Work-leads-dashboard/04fda85e-cf0a-4ee4-ba17-5ccccf598dc8.jsonl:24), particularly records 42, 57 and 71. The repo already provides a narrower “what’s next” procedure in [issue-tracker.md:76](C:/Users/Anon/Code/Work/leads-dashboard/docs/agents/issue-tracker.md:76).
- **Several sources mix historical openings with later corrections.** The ops [origin ticket:3](C:/Users/Anon/Code/Work/royal-bully-ops/.scratch/leads-dashboard/issues/01-leads-dashboard.md:3) says the dashboard is blocked on the meeting and not started, but its later records explicitly say “Unblocked” and record creation of this repo. The email [audit:118](C:/Users/Anon/Code/Work/royal-bully-ops/.scratch/lovable-email/audit.md:118) identifies its tables as October 9/12 history; [ticket 42:82](C:/Users/Anon/Code/Work/royal-bully-ops/.scratch/lovable-email/issues/42-forms-send-to-facades.md:82) records subsequent October 16 routing changes.
- **Some earlier-answer claims were demonstrably stale.** It proposed adding Nu Sunn’s owner forward, although [ticket 41:134](C:/Users/Anon/Code/Work/royal-bully-ops/.scratch/lovable-email/issues/41-nu-sunn-derive-before-asking.md:134) records it already added and traced. Git commit `8ff92fa`, at **04:08 Singapore time**, predates the answer at **21:04**. It also proposed an InterServer lookup whose completed scope and remaining account uncertainty were already documented in [ticket 47:105](C:/Users/Anon/Code/Work/royal-bully-ops/.scratch/lovable-email/issues/47-verify-trake-roofing-interserver-location.md:105).
- **Fresh decisions were missing even within dashboard context.** At 21:01 the user said anyone could sign in “for now”; the agent acknowledged this but deferred recording it. Minutes later, the other session called signup unresolved. See the [user’s statement:127](C:/Users/Anon/.claude/projects/c--Users-Anon-Code-Work-leads-dashboard/9f7d587d-4e85-4e10-862d-e3c80d2118d2.jsonl:127). Narrowing the answer to this repo did not recover that decision.
- **The session also held an older instruction snapshot.** Record 14 of the incident transcript contains project instructions naming local Markdown tickets as canonical; the supplied/current [AGENTS.md:61](C:/Users/Anon/Code/Work/leads-dashboard/AGENTS.md:61) names GitHub. This establishes a mismatch in that session, without establishing a general cause or refresh mechanism.

The copied ops comments are often useful: they carry decisions about facade routing, phone attribution and form requirements into their relevant dashboard issues. Their weakness is that imported history sits alongside current statements without consistent supersession.

The evidence establishes several material errors. It does **not** establish that “most” of the earlier answer was outdated, or that the model suffered malicious context injection.

**Concrete structural options**

| Option | What changes | Cost |
|---|---|---|
| Gate the existing pointers | Add a dashboard-only default and conditions to each ops link. | Smallest change; stale issue summaries and missing decisions remain. |
| **Local current roadmap with explicit dependency ownership — recommended** | Keep current dashboard decisions in #12 and owning issues; add a small dependency index; repair current summaries while preserving history. | Moderate initial reconciliation, then maintenance when decisions or dependencies change. |
| Copy relevant ops context into this repo | Maintain dated local extracts of glossary, contacts and setup records. | Self-contained reads, but duplicated operational facts need an explicit refresh process. Useful for evidence snapshots; costly as current context. |

The recommended option follows the global [working-notes rule:134](C:/Users/Anon/.claude/CLAUDE.md:134): project facts live in their owning project’s records. It also avoids creating another current-status document that duplicates #12.

**Exact proposed changes**

All changes below are proposals.

1. **Replace `AGENTS.md`’s “Start here” section and remove its mutable “Nothing is built yet” summary.** Proposed replacement:

   > This repo owns the leads dashboard’s planning, prototypes and implementation.  
   >  
   > For dashboard status or roadmap questions, reread this file and `docs/agents/issue-tracker.md`. Start with GitHub issue #12’s current summary and relevant issue comments. Recommend work within the user’s current dashboard scope, using the frontier procedure where applicable. Inspect the current branch and worktree when reporting implementation or prototype status.  
   >  
   > Consult royal-bully-ops when a dashboard task needs a specific external fact: facade setup, Client contact or routing facts, shared terminology, or access to a named system. Use `docs/agents/ops-dependencies.md` to select the source. A dependency supplies evidence for that task; it does not expand the task to the ops backlog.  
   >  
   > Historical briefs, snapshots and frozen tickets explain earlier decisions. Use the owning issue’s current summary and subsequent relevant decisions for present status.

   Move the response-output rollout link into the workflow documentation as provenance. Keep the actual response guidance pointer.

   The empty-scaffold statement needs qualification: the default route remains “coming soon,” but the current worktree contains a [first-pages prototype:1](C:/Users/Anon/Code/Work/leads-dashboard/src/routes/prototype/first-pages.tsx:1), explicitly using sample data and fake sign-in.

2. **Add `docs/agents/ops-dependencies.md` as a lookup index, without copying current contact values.**

   | Need | Source and ownership |
   |---|---|
   | Shared terminology | Specific sections of ops `GLOSSARY.md`; dashboard-specific definitions remain local. |
   | Facade setup and Client contact/routing facts | Ops Client Contacts source, facade checklist ticket 36 and relevant per-client records; retain their dates and verification states. |
   | Existing form/mail delivery | Ops ADR 0001 and relevant routing records; dashboard #3, #10 and #11 own the proposed integration. |
   | Access to a particular service | The relevant section of ops `docs/agents/sources.md`. |
   | Original requirements | Ops dashboard-origin ticket, labelled historical background. |

   Proposed rule:

   > Read the named dependency and its relevant later resolutions before reporting current status. Distinguish an intended arrangement, a configured route and observed delivery. Report the source’s last recorded check; claim a fresh live check only when one was performed.

3. **Clarify `GLOSSARY.md` without combining the two domain models.** Replace its introductory fallback with:

   > Definitions here govern dashboard work. Here a Lead is one person per Client holding their Messages; ops uses Lead for one qualifying submission.  
   >  
   > Shared terms are defined in the linked sections of the ops glossary: Client, Client site, Contact point, Facade email, Own email, Facade phone and Own phone. Consult those definitions when needed. Operational contact values and routing status are reached through `docs/agents/ops-dependencies.md`.

   Preserve the existing Channel, Message and Lead definitions. Their distinction from ops is already explicit in [dashboard GLOSSARY.md:19](C:/Users/Anon/Code/Work/leads-dashboard/GLOSSARY.md:19) and [ops GLOSSARY.md:35](C:/Users/Anon/Code/Work/royal-bully-ops/GLOSSARY.md:35).

4. **Repair issue summaries and decision capture.**

   Put a short **Current position** at the top of #12: current slice, settled decisions, parked work, unresolved user choices and links to owning issues. Retain earlier architecture decisions as dated history.

   Add a tracked issue for the current first-pages/CallSling prototype and its verdict, linking the existing worktree and recording the temporary signup instruction. Do not infer acceptance or a permanent production access policy.

   Add this proposed text to `docs/agents/issue-tracker.md`:

   > When writes are authorized, record an accepted decision in its owning issue before another session depends on it. Include who decided, date, scope, source and what it supersedes. Update the current summary and link the historical decision.  
   >  
   > Distinguish user decisions, agent proposals and observed setup. A later record supersedes an earlier one only within the same authority and scope; otherwise surface the conflict. Roadmap reads and supplied issue snapshots include complete relevant comments.

5. **Preserve `.scratch/` as evidence.**

   Keep its frozen-ticket banners, briefs and research. Add an index explaining their historical role and pointing to GitHub for current tickets. Do not rewrite old snapshots to resemble today’s state.

   This respects the explicit decision to keep `.scratch/` committed in [issue-tracker.md:31](C:/Users/Anon/Code/Work/leads-dashboard/docs/agents/issue-tracker.md:31).

6. **Make limited reciprocal repairs in ops.**

   Mark the dashboard-origin ticket as transferred/historical and point to #12. Reconcile current headers and action lists in the forms, SMS and email coordination records. For example, the [forms ticket:4](C:/Users/Anon/Code/Work/royal-bully-ops/.scratch/site-contacts-and-forms/issues/01-show-our-facades-and-standard-forms.md:4) says no blocker while its later comment pauses the work.

   Keep one current operational contact/routing register with dated supporting evidence. Separate its current summary from history: [next-sessions.md:70](C:/Users/Anon/Code/Work/royal-bully-ops/.scratch/lovable-email/next-sessions.md:70) still presents superseded questions as the full chores list.

   Proposed reciprocal pointer:

   > Ops owns external setup and operational Client contact facts. Before proposing a change to dashboard collection, capture or forwarding behaviour, consult dashboard issue #12 and the issue governing that integration. Dashboard priorities and behaviour are recorded there.

**Dashboard issue items needing reconciliation**

| Issue | Evidence and proposed treatment |
|---|---|
| **#1: initial CallSling answer and access checklist** | Later records establish the API specification, corrected `/api/all-text` endpoint, settings access and per-number checks. The final audit explicitly corrects the support-only backfill conclusion: historical calls have a CSV route. Promote these findings into the current answer; retain webhook payload/timing and API authorization uncertainties. See [access check:154](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/issues/01-callsling-calls-and-texts.md:154) and [route audit:179](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/issues/01-callsling-calls-and-texts.md:179). |
| **#12: CallSling summary** | “Events and text fields are unknown” is too broad after #1’s later records. Documented fields and displayed event selections are known; actual webhook delivery and payload remain unproven. |
| **#12: blanket build prohibition and screen waiting for the complete shape** | Its [latest comment](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/12#issuecomment-6234143057) establishes the CallSling-first, read-only slice. Annotate this exception rather than treating the entire wider map as finished. |
| **#6: active form-standard dependency and earlier questioning** | The same #12 comment pauses ops form-standard work until after the dashboard. [#6’s latest comment](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/6#issuecomment-6234009823) parks form minimum, junk rescue, signups, whole chats, unfinished forms and contacting people. Older passages should not reopen them now. |
| **#11 and #12: direct form posting as settled** | [#11’s later comment](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/11#issuecomment-6234142768) records the facade-route statement and explicitly leaves the choice open. This is an unresolved conflict requiring the user’s decision, not evidence that either route has been finally selected. |
| **#7: retired terminology and glossary warning** | Its question still uses “Business address,” “Facade number” and “Client’s phone.” Its historical comment also says the dashboard glossary still uses them, while the supplied glossary already defers to the renamed terms. Update current wording; preserve the dated comment. |
| **#3/#6: catch-all still presented as a question** | #6 records “Catch-all: yes” on October 15. Remove it from current unanswered questions while keeping implementation details open. |
| **#4/#12: whether Channels inside Client-owned tools count** | #6 already says they count when useful for reconciliation, with no work now. Their mechanics and access remain unresolved. Separate the settled inclusion principle from those unknowns. |
| **#12: staff-only access statement** | The later signup instruction needs recording as temporary current-work context. It does not establish a permanent production policy. |

I found **no later record disproving #13’s “InterServer API untried/no key” statement**. Ops [sources.md:111](C:/Users/Anon/Code/Work/royal-bully-ops/docs/agents/sources.md:111) still says that; the meeting’s intended future API use does not prove testing occurred. I also found no basis in the examined later records to retire #2, #5, #8, #9 or #10 wholesale.

**Checks, coverage and limits**

- Read all **13 exported issues and all eight GitHub comments**. Reproduced every supplied ops-mention count using standalone, case-insensitive `ops` matches.
- Confirmed the supplied `AGENTS.md` and `GLOSSARY.md` copies match disk by hash.
- Examined dashboard instructions, tracker documentation, relevant frozen records, prototype entry/sample-data files and Git history.
- Examined 24 substantive ops files and searched 163 Markdown files under ops `.scratch/` and `docs/`, excluding resume and local-dictation directories. Searched eight dashboard transcript files and inspected the relevant incident/signup records.
- No issue body or comment was omitted. The export lacks assignees and native dependency relationships, so the live frontier was **not verified**.
- Did not check live GitHub, DNS, mail delivery, CallSling or published artifacts. Operational findings above are recorded observations, not fresh live verification.
- No fixes or tests were run. Proposed verification after authorized edits: fresh-session dashboard roadmap, targeted facade-integration and Client-routing prompts, checking scope, preserved decisions and dated verification claims.

**Decision recommended:** adopt the explicit ownership and dependency structure. It keeps dashboard sessions focused while preserving access to real ops dependencies. The form-intake choice remains a separate behaviour decision in #11; keep it parked until the CallSling work needs it.