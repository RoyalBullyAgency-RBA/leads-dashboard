Status: **needs a decision**. Review complete; the ticket and implementation disagree about whether rows represent deliveries or calls. No files changed.

Ranked findings:

1. **P1 — Deduplication hides stored deliveries.** [messages.ts:48](C:/Users/Anon/Code/Work/leads-dashboard/src/lib/messages.ts:48) retains only the latest delivery per call ID, including only its fields. An in-memory reproduction returned one Message and no unread entries from two deliveries. The [e2e expectation](C:/Users/Anon/Code/Work/leads-dashboard/e2e/dashboard.spec.ts:54) explicitly requires this behavior, contradicting “every stored call delivery appears once.”

2. **P2 — An invalid timestamp can crash the whole list.** [messages.ts:81](C:/Users/Anon/Code/Work/leads-dashboard/src/lib/messages.ts:81) accepts positive finite values outside JavaScript Date’s range. With `timestamp: 1e20`, mapping produced a Message whose date formatter threw `RangeError: Invalid time value`. The delivery never becomes marked unread.

3. **P2 — “All messages” leaves the client filter active.** The filter is [local component state](C:/Users/Anon/Code/Work/leads-dashboard/src/routes/_authed/dashboard.tsx:51), while [the link](C:/Users/Anon/Code/Work/leads-dashboard/src/components/app-shell.tsx:45) navigates to the same route without resetting it. A React/TanStack DOM reproduction showed two rows initially, one after selecting a client, and still one after clicking “All messages.”

4. **P2 — “Latest delivery wins” can retain an older delivery.** [messages.ts:48](C:/Users/Anon/Code/Work/leads-dashboard/src/lib/messages.ts:48) truncates timestamps to milliseconds, then replaces on equality. Reproducing database-descending timestamps ending `.123900Z` and `.123100Z` retained the older delivery and its earlier status.

5. **P2 — Live inserts can duplicate unread deliveries across pages.** [callsling.ts:103](C:/Users/Anon/Code/Work/leads-dashboard/src/lib/callsling.ts:103) uses offsets against a changing table. Inserting between requests shifted the boundary: the reproduction returned **1,002 unread rows for 1,001 unique delivery IDs**, creating duplicate row keys.

6. **P2 — Overlapping polls can replace newer data with older data.** [dashboard.tsx:56](C:/Users/Anon/Code/Work/leads-dashboard/src/routes/_authed/dashboard.tsx:56) starts requests every ten seconds without sequencing them. Resolving the second request before the first reproduced a newer snapshot being overwritten by the older snapshot.

7. **P2 — The fake backend cannot exercise paging correctly.** [fake-backend.ts:36](C:/Users/Anon/Code/Work/leads-dashboard/e2e/fake-backend.ts:36) returns every fixture for every range. With exactly 1,000 fixtures, `allDeliveries` repeatedly receives full pages and never finishes. A bounded probe confirmed repeated requests; the existing small fixtures conceal this.

8. **P3 — Empty duration strings display a fabricated zero.** [messages.ts:179](C:/Users/Anon/Code/Work/leads-dashboard/src/lib/messages.ts:179) converts `""` and whitespace to `0`, displaying `0:00`. Reproduced both cases; the acceptance criterion requires a blank when no length is supplied.

9. **P3 — Empty-object fields disappear from details.** [messages.ts:155](C:/Users/Anon/Code/Work/leads-dashboard/src/lib/messages.ts:155) recursively flattens empty objects into no entries. Reproduced with `metadata: {}` and `call.extra: {}`; neither appeared among the fields.

**Backend isolation:** no current live-backend escape was established. The configured public URL matches the [literal interceptor](C:/Users/Anon/Code/Work/leads-dashboard/e2e/fake-backend.ts:34), and [authenticated routes disable SSR](C:/Users/Anon/Code/Work/leads-dashboard/src/routes/_authed.tsx:8). The “never touch live” guarantee is nevertheless conditional: unmatched origins and server-side requests are outside this interceptor. Blocking unexpected traffic and using an inert test endpoint are recommended safeguards.

**Checks and coverage:** examined all 11 files in the supplied diff and verified their hashes match the working tree. TypeScript passed with `--noEmit --incremental false`. In-memory probes reproduced the findings above; stable paging separately returned 2,001 unique rows across three requests. Inspected two of five existing screenshots: [call details](C:/Users/Anon/Code/Work/leads-dashboard/test-results/screens/2-real-call-details.png) and [unread delivery](C:/Users/Anon/Code/Work/leads-dashboard/test-results/screens/5-unread-delivery.png). No material standards violations found.

Playwright, Vitest, build, and live-account checks were **not run**. No live delivery count was established. The failure triggers used synthetic fixtures; their occurrence in production remains unknown. No browser tabs were opened.

**Decision needed:** should the main list contain one row per delivery or per call? Recommend preserving accessible delivery history either way and explicitly settling that acceptance criterion. The fixes and regression tests described here remain proposals.