Status: complete. Standards review only.

- **Documented breach — glossary vocabulary.** [GLOSSARY.md:29](/C:/Users/Anon/Code/Work/leads-dashboard/GLOSSARY.md:29) avoids “touch” for Message; line 34 avoids “contact” for Lead. [domain.md:43](/C:/Users/Anon/Code/Work/leads-dashboard/docs/agents/domain.md:43) requires that vocabulary. New `ContactList`/`ContactRow`, “Contact list,” and “latest touch” appear in [client-leads.tsx](/C:/Users/Anon/Code/Work/leads-dashboard/src/components/client-leads.tsx:289), including lines 324, 329, 332 and 386. They recur in `e2e/helpers.ts:23`, `e2e/leads.spec.ts:2,76,111,143,157`, and new `contactRows` imports/usages in `callsling`, `dashboard`, `sources` and `unassigned` tests. Proposed fix: consistently use Lead/Message terms.

- **Judgment — Mysterious Name.** [sources.spec.ts:61](/C:/Users/Anon/Code/Work/leads-dashboard/e2e/sources.spec.ts:61), `"const messageRows = contactRows"`, now locates Lead rows despite its name. Rename it `leadRows`.

- **Judgment — Repeated Switches.** [client-leads.tsx:532](/C:/Users/Anon/Code/Work/leads-dashboard/src/components/client-leads.tsx:532) repeats `"kind === \"answered\""` / `"kind === \"missed\""` for icon, styling and label at lines 532, 538–540 and 544. A shared configuration map would keep those choices together.

- **Judgment — Duplicated Code.** [leads.ts:174](/C:/Users/Anon/Code/Work/leads-dashboard/src/lib/leads.ts:174) and line 183 repeat `"calls.filter((m) => kindOf(m) === \"answered\")"`. Consider sharing the call summary between the state and sentence builders.

- **Incidental bug, static finding.** [client-leads.tsx:427](/C:/Users/Anon/Code/Work/leads-dashboard/src/components/client-leads.tsx:427) keeps collapsed state in an unkeyed `LeadPanel` (rendered at line 85). Hide one Lead’s calls, then select another: its calls remain hidden. Proposed fix: key the panel by Lead; add a regression test.

- **Incidental bug, static finding.** [Client route:56](/C:/Users/Anon/Code/Work/leads-dashboard/src/routes/_authed/clients/$clientId/index.tsx:56) memoizes `new Date()` without a clock dependency. With unchanged data and Source, the rolling period and current week stay stale. Proposed fix: refresh the computation as time advances.

Coverage/checks: examined all 13 changed-file diffs, named standards, and surrounding module/test idiom. No spec assessment. Runtime findings remain unverified; `node` was unavailable on PATH. Prettier, ESLint and TypeScript checks were skipped as requested. No files changed or browser tabs opened.