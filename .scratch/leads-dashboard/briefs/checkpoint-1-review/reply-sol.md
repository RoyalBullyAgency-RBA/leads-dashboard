**Status: complete — read-only review.** Two confirmed findings; no confirmed production auth defect.

1. **P2 · Test weakness:** “lets a signed-in visit … through” only checks that the pathname remains its initial `/dashboard`. A route error could preserve that URL and still pass. [app-routing.test.tsx:46](C:/Users/Anon/Code/Work/leads-dashboard/src/test/app-routing.test.tsx:46). Proposed improvement: assert successful dashboard matches and authenticated context, or render and assert dashboard content.

   The two redirect tests do check actual pathname changes under fixed mocked sessions. They don’t prove rendered content protection, session events, hydration, or preview compatibility: nothing renders, and the listener mock emits nothing. [app-routing.test.tsx:13](C:/Users/Anon/Code/Work/leads-dashboard/src/test/app-routing.test.tsx:13).

2. **P3 · Minor prototype mismatch:** The dark brand mark uses `bg-zinc-950`; the accepted prototype uses `--accent-solid: #18181b` (zinc-900). This affects the dashboard and mobile entry mark. [brand-mark.tsx:9](C:/Users/Anon/Code/Work/leads-dashboard/src/components/brand-mark.tsx:9); accepted sources: `3058578:variant-a.tsx:38`, `3058578:shared.tsx:43`. Proposed fix: `bg-zinc-900`. No functional consequence.

**Auth, SSR and preview assessment**

- The ordinary guard/listener gap is reconciled by Supabase’s `INITIAL_SESSION`, which reads the session when subscribing. The callback only updates React state. [auth.ts:12](C:/Users/Anon/Code/Work/leads-dashboard/src/lib/auth.ts:12); [locked-version SDK implementation](https://github.com/supabase/supabase-js/blob/v2.118.0/packages/core/auth-js/src/GoTrueClient.ts#L4186).
- On a null session, the layout removes `<Outlet />` before its effect redirects. The sign-out handler and layout effect both navigate to `/`; I found no demonstrated failure from those duplicate navigations. [\_authed.tsx:19](C:/Users/Anon/Code/Work/leads-dashboard/src/routes/_authed.tsx:19), [dashboard.tsx:21](C:/Users/Anon/Code/Work/leads-dashboard/src/routes/_authed/dashboard.tsx:21).
- Ignoring a remote logout error alone does **not** establish retained local login: auth-js 2.118.0 clears the current session on that error path. [SDK source](https://github.com/supabase/supabase-js/blob/v2.118.0/packages/core/auth-js/src/GoTrueClient.ts#L3939).
- `ssr: false` is correctly placed on both session-reading routes. Dashboard inherits it from `_authed`; the root shell doesn’t read auth. This matches [TanStack’s documented SSR inheritance](https://tanstack.com/start/latest/docs/framework/react/guide/selective-ssr#inheritance). I found no static path that server-renders dashboard content.
- `currentSession()` awaits the generated client’s asynchronous storage, so it doesn’t assume synchronous localStorage. [auth.ts:7](C:/Users/Anon/Code/Work/leads-dashboard/src/lib/auth.ts:7), [previewAuthStorage.ts:66](C:/Users/Anon/Code/Work/leads-dashboard/src/integrations/supabase/previewAuthStorage.ts:66).

**Hypothesis, not a defect:** A delayed broker read might produce an older non-null `INITIAL_SESSION` after `SIGNED_OUT`; the hook accepts every snapshot. Whether that ordering occurs remains unverified. Recommend a controlled delayed-storage/event-order test before changing the implementation.

**Spec and instructions**

No other static gap found against stories 1–7 and 22. The empty state explains CSV and webhook ingress and states neither is connected. [dashboard.tsx:73](C:/Users/Anon/Code/Work/leads-dashboard/src/routes/_authed/dashboard.tsx:73). “Clients” follows the later recorded decision. [status.md:25](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/status.md:25).

The rewritten [AGENTS.md:100](C:/Users/Anon/Code/Work/leads-dashboard/AGENTS.md:100) contains **no demonstrated falsehood**: commit `dec787d`, generated headers, project ref, ignored `.env`, and named environment variables support its local claims. “Lovable’s sandbox holds its own copy” remains unverified.

**Behaviour question for Stefan, not a defect:** Should sign-out end this session or every device’s sessions? The current SDK default is global. My recommendation is current-session logout unless signing out everywhere is intended.

**Checks and coverage:** Examined all eight tracked changed files, four new source files, generated routing, integration usage, spec snapshot, status, and accepted prototype A/shared components. Parallel Standards review found no documented-standard violation. `git diff --check` passed.

No tests, build, browser rendering, or live Cloud checks were repeated; Node was unavailable in this shell. The brief’s successful checks remain implementer-reported evidence. No files or accounts changed; no browser tabs opened. Recommended next step: strengthen the successful-route assertion and test delayed preview-session events.