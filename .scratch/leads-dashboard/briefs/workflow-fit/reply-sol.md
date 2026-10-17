**Status: complete.** Recommendation only; nothing changed. Evidence is the local repo and the supplied 2026-10-17 snapshots, not live accounts.

**Use a prototype-led build loop for #14 through Monday:** settle behaviour by trying it, build a small working slice, test it, have Codex review it, then record what landed and what comes next. Keep the useful safeguards; remove mandatory planning ceremonies between those steps.

**1. Keep #14, but skip the full `/to-tickets` ceremony.**

The accepted prototype earns its cost: Stefan reached acceptance through three rounds of trying and revising the UI. That directly fits his working style. The acceptance names commit `3058578` and explicitly distinguishes the prototype from production code ([#12 acceptance record](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/12#issuecomment-6234526311), present in the snapshot).

The spec also earns its cost. It preserves scope, exclusions, test boundaries and live approvals. But its 34 stories include 11 marked **inferred**, and it has no comments in the export. Acceptance of the prototype should therefore not become blanket approval of every additional behaviour in the spec. In particular, demonstrate untried import outcomes rather than sending Stefan another questionnaire ([#14 snapshot](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/briefs/workflow-fit/ticket-14.json:1)).

For #14, decomposition is useful; publishing a dependency graph and asking Stefan to approve its granularity is poor value. `/to-tickets` explicitly requires those questions, approval iteration and separate issues. Its useful principles—complete, independently verifiable slices sized for available context—can be retained in a short checklist under #14 ([skill](C:/Users/Anon/Code/Work/leads-dashboard/.agents/skills/to-tickets/SKILL.md:26)).

I recommend these checkpoints:

| Checkpoint | Verifiable finish | Genuine gate |
|---|---|---|
| Real entry and sign-in | Accepted layout, real account/session, protected empty dashboard | Cloud approval and configuration |
| Past calls visible | CSV → stored Messages → campaign list and details; repeat imports verified | Real CSV format confirmed; working authenticated app |
| Raw webhook capture | Valid signed delivery stored durably; invalid delivery rejected | Cloud; live activation waits for the specified approvals |
| Live calls/texts visible | Real sample mapped into the view; cross-source duplicates addressed | Captured call/text samples and the working view |

These are proposed execution checkpoints, not newly approved scope. The last should become a separate follow-up ticket **after samples exist**, as #14 already prescribes. Avoid manufacturing detailed acceptance criteria for an unknown payload.

The other workflow pieces should have these roles:

- **Keep research and #12:** they preserve findings and future questions. Do not require the remaining architecture questions to finish before this slice; #12’s later comments already establish CallSling-first building.
- **Keep implementation tests, Codex review and commit trace:** these replace Stefan’s need to review code. The existing implementation workflow correctly requires landed SHAs and records what later sessions must not re-derive ([implementation trace](C:/Users/Anon/Code/Work/leads-dashboard/.agents/skills/implement/SKILL.md:18)).
- **Drop automatic session clearing between small checkpoints.** Continue while context remains useful; checkpoint before a necessary reset. That follows the existing phase guide, which explicitly puts continuing first ([guide](C:/Users/Anon/Code/Work/leads-dashboard/.agents/skills/ask-matt/PHASE-BOUNDARIES.md:19)).
- **Use retros when friction repeats and at the Monday review**, rather than as a ceremony after every small ticket.

**2. Use two views of one maintained current-state record.**

Stefan needs a visual working page. An agent needs precise pointers. Giving both audiences the same presentation creates unnecessary reading; maintaining two independent status narratives creates drift.

My recommendation is a small checked-in milestone record beside the existing roadmap source, rendered into that page. Agents read the same record through an `AGENTS.md` pointer. Each milestone needs only:

- State, distinguishing **prototype accepted**, **implemented**, and **verified live**.
- Next action, owner and actual blocker.
- Links to the controlling decision/spec, relevant code/tests and landed commit.
- Last verified date and any unverified claim.

Stefan’s page should lead with the Monday outcome, what works now, and **what currently needs him**. Sources and technical evidence belong behind a click. The Client Contacts source already demonstrates this useful pattern: progress marks, owner filters and expandable evidence ([source](C:/Users/Anon/Code/Work/royal-bully-ops/.scratch/lovable-email/pages/email-status.html:199)).

The current roadmap needs reconciliation before it can serve that purpose. Its first-step plan includes Client mapping, reports-app backfill and transcription; #14 defers those. Its “Waiting on you” section asks about form transport, whereas the latest spec identifies Cloud approval as the first live gate ([roadmap plan](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/pages/overview.html:313), [current ask](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/pages/overview.html:338), #14).

Keep GitHub as the **decision history and work tracker**. Make #12 point to the current effort record and active spec; avoid another independently written status summary in every handoff. A published artifact should show its source revision and refresh date so an older copy is recognisable.

**3. Make the repo explain the implementation as it lands.**

Tickets explain intent and history. A fresh session should find the implementation through names, interfaces, tests and a short code map.

There is little production structure to document yet: `/` is still a placeholder, the prototype explicitly uses fake sign-in and sample data, and the only tracked test file is a route-matching smoke test ([home](C:/Users/Anon/Code/Work/leads-dashboard/src/routes/index.tsx:17), [prototype](C:/Users/Anon/Code/Work/leads-dashboard/src/routes/prototype/first-pages.tsx:1), [test](C:/Users/Anon/Code/Work/leads-dashboard/src/test/app-routing.test.tsx:7)).

As Claude implements, I recommend:

- A clearly named **CallSling intake module**, owning parsing, signature verification, source preservation and duplicate handling behind the small interface already proposed in #14.
- Thin routes that call it; keep data rules out of page files.
- Nearby tests and sanitised fixtures that demonstrate its contract.
- Versioned schema, access rules and endpoint configuration instructions.
- A short root README mapping “change intake / change the view / verify access” to actual files and commands.

Use glossary terms consistently: a Message is not a Lead. Add “campaign” and “CallSling company” when their meaning is settled. Record consequential rationale near the relevant module or in a small ADR; keep dated user decisions linked to their issue records.

There is already useful navigation work on `main`: commit `d29a194` makes the dashboard’s own repo the starting point and adds an explicit map to sibling-owned facts. Preserve that rather than re-deriving ops context ([main entry point](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/blob/d29a1946d9186fa52a93641c267c7946278c37d8/AGENTS.md#L22)). It is absent from the checked-out prototype branch. Also reconcile the root README’s obsolete instruction to keep the project empty ([README](C:/Users/Anon/Code/Work/leads-dashboard/README.md:3)).

**4. Simplify administration without losing evidence or correctness.**

Fewer tickets lose some independent scheduling, dependency tracking and per-piece acceptance. Guard against that with the checkpoint table, one active implementation checkpoint, and a completion record containing commit, verification result and next action. Split a checkpoint when it needs another owner, a separate release, or more context than one session can safely handle.

Preserve these safeguards:

- **Decision provenance:** #12’s original body still says staff-only access and no building; later comments supersede both. A short current pointer must link to the superseding records, not flatten that history ([#12 snapshot](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/briefs/workflow-fit/ticket-12.json:1)).
- **Evidence gates:** the actual webhook payload remains unknown, and the recorded CSV inspection did not download the file. Neither should become “verified” through ticket wording ([CallSling findings](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/issues/01-callsling-calls-and-texts.md:179)).
- **Meaningful verification:** retain import/re-import/overlap tests, signature tests, actual access-rule checks and the visible end-to-end journey specified in #14.
- **Behaviour ownership:** the proposed minute-level duplicate key could collapse two legitimate same-minute calls. That is a hypothetical collision, not an observed one. Claude should test it; if source identity remains ambiguous, demonstrate the consequence to Stefan. My recommendation is to preserve distinguishable records rather than silently discard one.

**Checks and coverage:** inspected all 14 issue-list records—9 open, 5 closed—the full #12 export with 8 comments, and #14 with none; workflow instructions, glossary, routing/test setup, prototype behaviour, roadmap source and relevant Client Contacts source. Compared local `main` (`d29a194`) with prototype HEAD (`3058578`). Initial and final working-tree status matched. No tests, builds, browser pages or live integrations were run; no browser tabs were opened. Native GitHub dependencies and assignees were not included in the exports. A sister-repo Git query was refused by its ownership check; relevant files were read directly without changing configuration.

**Recommended next decision:** try this lighter process for #14 through Monday 2026-10-19? **I recommend yes.** It changes the workflow, while preserving the recorded scope, Stefan’s behaviour decisions and live-action approvals. Monday delivery remains uncertain until the real CSV and webhook evidence are available; any reduction in the promised slice belongs to Stefan.