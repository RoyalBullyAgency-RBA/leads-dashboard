# Review: #23, live CallSling calls in the dashboard

Repo: leads-dashboard (TanStack Start + Supabase via Lovable Cloud). The change is in
`change.diff` next to this brief (uncommitted working tree; bun.lock omitted). Ticket text:

> Each stored CallSling call delivery shows up in the dashboard as a Message: grouped by client
> (the CallSling company) with its campaigns under it, newest first, with the details of the
> selected call alongside. Built against the real `user.call` delivery stored on 2026-10-17.
> Acceptance: every stored call delivery appears once, under its company and campaign; a row
> shows call or text, direction, caller and tracking numbers, time in Central, status and
> length (blank when CallSling sends none); the details show every field CallSling sent and a
> link to its recording; a delivery that can't be mapped is still listed, marked, never
> dropped; a Playwright run with a screenshot of the view.

What the change does: `src/lib/messages.ts` maps stored deliveries (table
`callsling_deliveries`, readable by any signed-in user) to Messages on read, deduplicating by
CallSling call id (latest delivery wins); anything without a `call` object, company or campaign
is kept as "unread". `src/routes/_authed/dashboard.tsx` is the view, polling every 10 s.
`@playwright/test` and `typescript` were added as dev dependencies (the user approved test
deps); `e2e/` runs against the local dev server with every Supabase request faked.

The real payload (numbers redacted) is the `realCall` object in `e2e/dashboard.spec.ts`.

Review for: correctness against the acceptance criteria, mapping/dedupe edge cases, anything
that could drop or hide a delivery, the polling/paging fetch (`allDeliveries`), test quality,
and whether the e2e fake backend could ever reach the live project. Rank by severity with file
and line. Read-only: do not edit files.
