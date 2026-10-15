# 01: Use Interserver's API for client DNS and mail setup

Status: needs-triage
Type: research
Blocked by: none

Pinned by Stefan, 2026-10-15, from a royal-bully-ops session: "note the inter-server API as an
effort; might be deserved in the lead dashboard". Nothing decided yet.

## What we know

- Research: `../royal-bully-ops/.scratch/lovable-email/research/interserver-dns-api.md`
  (2026-10-10). Interserver's customer REST API (`https://my.interserver.net/apiv2`, one
  `X-API-KEY` header) lists zones and adds, edits and deletes DNS records. The key has the whole
  account's power and can't be limited to DNS. No key exists yet; untried.
- Today every client DNS change goes through the Interserver web portal by hand, and every
  facade forwarder through WHM's JSON API from a signed-in browser tab
  (`../royal-bully-ops/docs/agents/sources.md`).
- Client domains whose DNS is in our Interserver account include adventurerhyme.com,
  trakeconstruction.com, trinityhearing.com, johnsroofingdfw.com and flyingcowroofing.com.

## Question

Should the leads dashboard set up a client's DNS records and facade email itself (through the
Interserver API and WHM's API) as part of the central per-client config, and what does that
need (keys, scopes, who may trigger a change)?
