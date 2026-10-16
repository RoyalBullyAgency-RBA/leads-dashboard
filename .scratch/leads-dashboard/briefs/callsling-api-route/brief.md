# Brief: what is the route to CallSling call and text data, and is CallSling support needed?

Type: diagnosis / audit. Written 2026-10-17 for two independent auditors (Claude subagent and
GPT-6.1 Sol). Name the user, Stefan, with they/them.

## Context

Royal Bully Agency is planning an internal leads app (Lovable Cloud: TanStack Start front end,
Supabase edge functions as the backend, no fixed outgoing IP). Calls and texts to Royal Bully's
CallSling tracking numbers ("Facade numbers") must reach the app as Messages: per call the
caller number, time, duration, status, tracking number, recording (and a transcript, made by
CallSling or by us); per text the sender, body, time and tracking number. The planning map
allows any source to arrive "by API or by file import", deduplicated. Old calls exist
(back to at least April 2026) and would be useful for later reconciliation against jobs CRMs.

Sources in `sources/` (read them): CallSling's Swagger spec (`01-callsling-api-doc.json`, from
https://callsling.com/api/documents), two earlier research write-ups, and the planning ticket up
to 2026-10-16.

## New observations, 2026-10-17 (Claude in Chrome, Stefan's login, read-only)

Stefan's CallSling login was recently given access to the Integrations pages.
- `/webhook-settings` opens. One "Webhook URL" text field, empty. Checkboxes, all ticked:
  All Events; Calls (Incoming Call, Outbound Call); Text (Incoming Text, Outbound Text); Email
  (Incoming Email, Outgoing Email). A Save button. A company selector at the top shows
  "WB Roofing" (options: each company, "All Select Campaigns", "All Campaigns").
- `/webhook-document`: the public signature guide (HMAC-SHA256 of the raw body, `X-Signature`
  header, key from "Generate Signature Key"). No list of events, no payload example.
- `/api-key` opens. A password-type `api_key` field holding a 21-character key; buttons Show,
  Copy, Generate New Key; a hidden input `authorize_setting` with an empty value. An "API User
  Guide" on the page says to authenticate with `/api/authenticate` and send
  `Authorization: YOUR_API_KEY`. No text on the page mentions IP, allowlist or whitelist, and
  no IP-address-like strings appear in it.
- Integrations menu links: API Key, API Documentation (`/api/documents`), Generate Signature Key
  (`/webhook-signature-key`, not opened), Webhook Settings, Webhook Documentation, Google
  Analytics Settings, Automation Rules (`/automation-rules`, not opened), and a "Zapier
  Integration" link (`zaiper-integration`, not opened). Numbers page links include
  `/lead-settings`, `/report-setting`, `/locked-numbers`, `ai-number-list`, `reroute-numbers`.
- API probes, run from the browser page at callsling.com on Stefan's machine (the same public
  IP as earlier curl probes), POST with JSON `{page:1, per_page:1-2}`:
  `/api/all-calls`, `/api/all-text`, `/api/tracking-numbers`, `/api/all-companies` all return
  HTTP 403 `{"status":false,"message":"Forbidden: Your server IP is not authorized to access
  this resource."}`, identically with `AuthorizationToken: Token api_key=<key>`, with
  `Authorization: <key>`, with the signed-in session cookie included, and with no key at all.
  `/api/authenticate` (email + password) was not tried.
- Tracking-number edit pages (13 numbers): call recording on for all 13; `enable_text` on for
  10; `is_transcribe_enabled` off for all 13; a separate `transcribe` checkbox on for one.

## Question

Stefan asks: "does this mean we 100% need to email CallSling support?" Audit that.
1. What is causing the 403, and how sure can we be? Is there any setting, API version, auth
   method or endpoint we can reach ourselves that avoids it?
2. List every route by which call and text data (new and historical) could reach the app,
   e.g. API, webhook, Zapier or other integrations, exports, anything else you find. For each:
   does it need CallSling support, does it need a fixed IP, what does it deliver, what is
   unknown.
3. Verdict: which needs (if any) can only be met through CallSling support, and what exactly
   should support be asked? Where support is not strictly needed, say so.

## Limits

- You may read CallSling's public pages and docs, and (Sol) browse Stefan's signed-in Chrome
  read-only. Opening a page is fine; do not click Generate, Save, Send, Delete, Connect, or any
  button that creates or changes anything. Do not open `/webhook-signature-key` (it may
  create a key). Do not reveal, copy or type any key or password.
- Keyless probes of CallSling endpoints are fine. Do not call `/api/authenticate`,
  `/api/send-sms`, `/api/make-call`, `/api/block-number` or `/api/unblock-number`.
- Separate what you observed (with URL or file and line) from what you infer.

## Reply format

Status; findings per question with evidence; route table; verdict with confidence; checks not
done. Under 900 words.
