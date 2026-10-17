# 05: How do outside senders reach a Lovable Cloud app?
> **Moved to GitHub as [#5](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/5) on 2026-10-17.** This file is frozen; edit the issue.

Type: research
Status: resolved
Blocked by: none
Map: [map.md](../map.md)

## Question

The app is a new Lovable project (Lovable Cloud). Its intake must accept Messages from outside:
a Client site's form (another Lovable project, a browser), our mail server's script, CallSling,
a chat.

- How does a Lovable Cloud app expose an endpoint to callers outside it (edge functions,
  public or with a key), and what are the limits (CORS, size, rate, cold starts, timeouts)?
- How should a sender prove which Client it is, and how is the endpoint kept from spam and
  abuse when a browser can see whatever a form sends?
- Can the app's database or functions be reached from other Lovable projects' server code
  (their edge or server functions) rather than the visitor's browser?

Sources: Lovable docs, Supabase docs (Lovable Cloud runs on Supabase), our existing sites'
`submission-notify` setup in `../royal-bully-ops/submission-notify/`.

## Answer

Researched by Sol (GPT-6.1 Sol, research job, 2026-10-15); full findings with sources in
[research/05-reaching-a-lovable-cloud-app.md](../research/05-reaching-a-lovable-cloud-app.md).
Research status: partial (Lovable Cloud's own limits aren't documented).

- **Senders reach the app through its edge functions' URLs** (Cloud → Edge functions → Copy
  URL). A function can accept callers without a signed-in user and check its own credential.
- **No project can read another's Cloud database** (Lovable database FAQ, checked by Claude
  2026-10-15). So Client sites must send to the app; the app can't pull from their tables.
- **Anything a browser sends can be read and changed,** so a key in a form can label a Message
  but not prove which Client sent it. The sound pattern: each sender (a site's server function,
  the mail script, CallSling's webhook, a chat backend) holds its own intake credential, which
  the app maps to the Clients and Channels it may send for.
- **Limits:** Supabase's hosted numbers (2 s CPU, 150 s timeout, 256 MB) are a guide only;
  Lovable Cloud's own payload, rate and cold-start limits aren't published. Spam protection
  (rate limits, a challenge such as Turnstile) has to be built; Lovable gives none for
  functions.
- **Decided (Claude, implementation):** sites send through their own server code, not the
  visitor's browser, so their credential stays private. Ticket 06 settles the shape.
- **For Stefan, raised to ticket 11:** what a visitor sees if the app refuses or is down when
  they submit. Sites keeping their own copy (2026-10-15) covers data loss during switch-over.
