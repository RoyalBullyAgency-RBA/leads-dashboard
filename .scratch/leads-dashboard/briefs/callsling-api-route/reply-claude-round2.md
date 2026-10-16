# Reply (Claude subagent), round 2

## 1. Disagreements

- **Where I was wrong: "strictly support-only, high confidence."** Sol is right. Two things undercut it:
  - **API polling.** The gate is controlled by CallSling. But nobody has yet looked for an owner-level setting, by having Michael open `/api-key`. The page's hidden `authorize_setting` field is unexplained. "Needs support" holds only after Michael's view shows nothing.
  - **Historical texts.** The `/text-leads` table shows date, sender, tracking number and message. So texts can be copied manually or by portal extraction without support. That route is poor, but it exists.
- **Where I still differ from Sol: who controls the gate.** Re-probed keyless today, `/api/all-calls`, `/api/all-text`, `/api/statistics` and `/api/blocked-numbers` all return the IP 403. A request with no key cannot identify an account, so the gate is not something a key holder can switch off per key. That is an inference, but a tight one. Sol could not reproduce the 403 because their curl returned 000.

## 2. What Sol found

- **910 calls, Apr 1 – Oct 16, on Call Reports: unverified.** My Chrome tab had been signed out (it showed the login page), and I cannot sign in. Earlier today I did see the CSV and PDF links and the columns, Recording included.
- **Reports-app DB as a backfill source: valid, and I missed it.** It holds calls only, no texts: 390 cached calls up to April, plus 1,214 `oakpoint_calls` rows. Many recording links have expired (sources/01-callsling-claude.md:23-53, 110-112).
- **Lead Generated: partly verified.** leadgenerated.com/home says "Connect your CallSling account and have all your data available". It describes no export, API or webhook, so it is a third-party copy of the data, not a route to our app.
- **The `/api/calls` readings, made precise.** Keyless GET and POST to `/api/calls` and `/api/sms` return **HTTP 200**, `text/html`, body `{"error":"HTTP Token: Access denied"}`. That shows only that this path does not answer a keyless request with the IP message. Whether it checks IP after a valid token is unknown. The path is absent from the spec, so "not IP-gated" in my first reply overstated it.

## 3. Revised verdict

**No, CallSling support is not 100% needed today.**
- **Live calls and texts:** webhook, with Zapier as a fallback.
- **Historical calls:** Call Reports CSV plus the reports-app DB.
- **Historical texts:** portal copy, as a last resort.
- **Support becomes needed only for polling the API.** Do that after Michael's `/api-key` view shows no IP setting, and only if the webhook proves insufficient.
- **Confidence:** medium-high, pending one test call and one test text through the webhook.

If support is contacted, ask:
1. Is `/api/*` restricted by IP? Where is that managed? Can it allow our fixed IP, or exempt our key? What is `authorize_setting`?
2. What is the webhook payload for each event: IDs, recording URL, duration, status? Does it fire at call end? Are failures retried?
3. Can `/api/all-text` return a timestamp and an ID, and can texts since April 2026 be exported?
4. How long are recordings kept, and what does transcription cost?
