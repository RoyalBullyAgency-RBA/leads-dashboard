**Status: partial.** External HTTP intake is supported by the documented function capabilities. Cloud-specific payload, ingress-rate, timeout and cold-start guarantees remain unconfirmed. Direct access to another Lovable Cloud project’s database is explicitly unsupported in Lovable’s documentation.

**Verified findings**

Lovable Cloud exposes an Edge Function endpoint under **More → Cloud → Edge functions → select function → Copy URL**. The function runs server-side and reads project secrets. It becomes unavailable when Cloud is paused. Use the copied URL; Lovable’s page does not specify a Cloud URL pattern. [Lovable Edge functions](https://docs.lovable.dev/features/edge-functions)

Supabase documents these authentication patterns. They describe the underlying mechanism, but this run did not verify which configuration or newer SDK a freshly created Lovable Cloud project supports:

| Caller/access | Documented Supabase mechanism |
|---|---|
| Signed-in user | User JWT in `Authorization: Bearer …`; default `verify_jwt=true`, plus authorization in the handler |
| Server with a project secret key | Key in `apikey`; current SDK’s `auth:'secret'` validates it |
| Anonymous/public caller | `verify_jwt=false`; the handler supplies any required authentication |
| External webhook | `verify_jwt=false`, then verify the provider’s signature inside the handler |

Disabling JWT verification removes the platform check; it does **not** prevent the handler from requiring its own credential. Current Supabase docs also warn that passing the platform check with an API key alone does not authenticate the caller. [Securing functions](https://supabase.com/docs/guides/functions/auth), [Authorization headers](https://supabase.com/docs/guides/functions/auth-headers)

Newer Lovable projects use TanStack Start server functions for outgoing API integrations; older React + Vite projects use Edge Functions. Both can call an internet API with credentials kept server-side. **Inference:** another Client site’s server code can therefore call the intake function’s HTTP endpoint. No cross-project call was tested here. [Lovable API integrations](https://docs.lovable.dev/integrations/any-api)

A newer app can also implement an HTTP API route: TanStack documents path-based `POST` handlers, and Lovable recognizes API routes as backend code. Its external reachability under Royal Bully’s chosen publication/access settings remains untested. [TanStack server routes](https://tanstack.com/start/latest/docs/framework/react/guide/server-routes), [Lovable backend security](https://docs.lovable.dev/tips-tricks/security-best-practices)

**Database access needs a separate answer.** Lovable’s FAQ says each Cloud project has an isolated backend and one project cannot read another’s Cloud database. Generic Supabase REST capabilities do not establish an exception. A receiving function can instead write its own database. Direct cross-Cloud REST access using another project’s URL/key remains an **unverified hypothesis**, in tension with that FAQ. [Lovable Database FAQ](https://docs.lovable.dev/features/database#faq), [Supabase REST API](https://supabase.com/docs/guides/api)

**Limits and browser interoperability**

Lovable Cloud uses Supabase’s open-source foundation; it is separately managed from an owned Supabase project. Consequently, Supabase hosted-plan numbers should not be stated as confirmed Lovable Cloud limits. [Lovable Cloud](https://docs.lovable.dev/features/cloud), [Supabase integration](https://docs.lovable.dev/integrations/supabase)

| Topic | Verified evidence and limitation |
|---|---|
| CORS | Browser calls need `OPTIONS` preflight and appropriate response headers, including on errors. Current Supabase wrapper handles these; manual handlers must supply them. [CORS documentation](https://supabase.com/docs/guides/functions/cors) |
| Payload size | No current Cloud Edge request-body cap was found in the examined documentation. Supabase’s current Limits page also omits one. Its **20 MB/5 MB** limits concern deployed code bundles, not Message payloads. [Supabase Limits](https://supabase.com/docs/guides/functions/limits) |
| CPU and memory | Hosted Supabase documents **2 seconds CPU per request**, excluding asynchronous I/O, and **256 MB memory**. Cloud equivalence is unconfirmed. [Limits](https://supabase.com/docs/guides/functions/limits) |
| Timeouts | Hosted Supabase documents a **150-second response timeout**, returning 504; worker lifetime is **150 seconds Free / 400 seconds paid**. Worker lifetime can encompass multiple requests. Cloud equivalence is unconfirmed. [Limits](https://supabase.com/docs/guides/functions/limits) |
| Cold starts | Supabase says cold starts are possible. No guaranteed Cloud cold-start duration was found. [Functions overview](https://supabase.com/docs/guides/functions) |
| Ingress rate | No numeric Cloud Edge ingress cap was found. Lovable’s Free hosting limit is **1,000 server requests/project/10 seconds**, counting page loads and server-function calls; this is not a documented Cloud Edge cap. [Lovable Hosting](https://docs.lovable.dev/features/hosting) |
| Abuse protection | Lovable documents automated protection on published apps, without specifying separate Cloud Edge endpoint coverage or thresholds. Supabase’s function-chaining limiter explicitly excludes inbound requests, so it is not intake spam protection. [Hosting](https://docs.lovable.dev/features/hosting), [Nested calls](https://supabase.com/docs/guides/functions/recursive-functions) |

CORS governs browser access. **Inference:** it cannot prove a Client’s identity or stop a script outside the browser from calling the endpoint. [Browser CORS model](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)

**Client authentication and abuse controls — proposals, not implemented**

A browser-visible Client ID or key can label a submission, but cannot prove that it came from that Client’s site. Frontend code and requests can be inspected or changed; Supabase publishable/legacy `anon` keys are public credentials. Secret/service-role keys bypass RLS and must remain server-side. [Lovable security](https://docs.lovable.dev/tips-tricks/security-best-practices), [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)

My technical recommendation is an **intake-only credential per controlled sender**, validated by the receiving function and mapped there to permitted Clients and Channels. This avoids distributing the receiving database’s privileged key. A caller-supplied `client_id` should be checked against that mapping.

| Sender | Proposed Client attribution |
|---|---|
| Client site’s server function/Edge Function | Private sender credential bound to that Client; browser input cannot choose another Client |
| Mail-server script | Authenticate the script, then map the delivered-to Facade email to Client config |
| CallSling | Authenticate its documented webhook mechanism, then map the verified tracking number; its actual capabilities remain unresolved in ticket 01 |
| Chat | Controlled chat backend uses a scoped credential; a browser widget has the same public-input problem as a form |

CallSling and chat authentication are not established by this research. Their separate tickets remain open. [CallSling ticket](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/issues/01-callsling-calls-and-texts.md:10), [Chat ticket](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/issues/04-chats-on-client-sites.md:10)

Proposed abuse controls are server-side validation and byte limits, shared atomic rate counters per sender/Client, duplicate-event protection, and—if Stefan chooses the visitor behaviour—a browser challenge. Supabase supplies an atomic rate-limiting example. Turnstile requires server verification; its tokens are single-use, expire after five minutes, and expose hostname/action for checking. These controls reduce abuse; they do not establish that a Message is a real Lead. [Rate-limiting example](https://supabase.com/docs/guides/functions/examples/rate-limiting), [Turnstile validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)

**What the existing setup proves**

The inspected master `submission-notify.ts` sends an outgoing `fetch()` request to Resend and reads `RESEND_API_KEY` from `Deno.env` or `process.env`. Its `siteTag` appears in request metadata; its idempotency key uses the saved submission ID and recipient. It contains no receiving endpoint or Client-authentication mechanism. [Shared sender](C:/Users/Anon/Code/Work/royal-bully-ops/submission-notify/submission-notify.ts:56), [Environment reader](C:/Users/Anon/Code/Work/royal-bully-ops/submission-notify/submission-notify.ts:129)

The repository’s rollout audit records both Edge Function and server-function deployments. That is existing project evidence, not fresh live verification. Secrets belong in each project’s **More → Cloud → Secrets** runtime storage; proposed intake credentials have not been created. [Rollout audit](C:/Users/Anon/Code/Work/royal-bully-ops/.scratch/lovable-email/audit.md:116), [Lovable Secrets](https://docs.lovable.dev/features/secrets)

**Decisions for Stefan**

- **Direct browser intake or a site-server hop?** Direct intake exposes every static credential; a server hop permits private sender authentication but adds a dependency. My technical recommendation is the server hop.
- **What happens when a challenge, limit or intake outage blocks a submission?** Controls can affect valid visitors. Stefan owns the acknowledgement, retry and retention behaviour; those must be specified before implementing thresholds.
- **When does spam classification affect forwarding?** A Message may be spam under the glossary, and ticket 09 leaves classification and forwarding order open. Authentication must not silently settle that behaviour. [Message definition](C:/Users/Anon/Code/Work/leads-dashboard/GLOSSARY.md:14), [Ticket 09](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/issues/09-spam-tests-pitches.md:10)

**Checks, coverage and next step**

Examined both named glossaries, the map, all 11 leads-dashboard tickets, `sources.md`, the email spec/audit, and both `submission-notify` source/test files. Searched and read official Lovable/Supabase docs for endpoints, auth, CORS, payloads, rates, cold starts, timeouts and cross-project access; also checked official TanStack, Mozilla and Cloudflare documentation. Initial combined output was truncated; cited repository sections were recovered in smaller reads.

No application tests, live submissions, account configuration checks or load tests were performed. No files were changed, secret values retrieved, messages sent or browser tabs opened.

Next, obtain Cloud-specific documentation clarification for payload/rate/concurrency limits, timeouts, supported auth configuration, and endpoint reachability with an internal website. Then propose isolated tests for cross-project calls, invalid credentials, Client mismatch, CORS, oversized bodies, concurrent throttling, duplicate retries and timeout-after-save recovery. **Those tests remain proposals.**