> Copied here on 2026-11-04 with the "A source of truth for each client" map, so this repo
> holds it. It cites royal-bully-ops' ADR 0002 and phone-provider tickets. ADR 0002, in short:
> each client's numbers and their A2P registration live in its own subaccount of Royal Bully's
> Twilio, and GHL sits on top, linked one-to-one.

# Can a GHL sub-account be created from a client's facts in one click, with guards?

Research for work-overview ticket 05, 2026-11-04. Read-only throughout: one `GET /locations/search`
with the agency token in `vapi-n8n-ghl/.env`; nothing created, changed or deleted. Builds on
ADR 0002 and phone-provider tickets 02, 03 and 05.

## 1. The API that creates a sub-account

- **`POST /locations/`, "Create Sub-Account (Formerly Location)"**, needs an **agency** token
  with scope **`locations.write`**. HighLevel's own OpenAPI file states: "This feature is only
  available on Agency Pro ($497) plan." ([locations.json, GoHighLevel/highlevel-api-docs](https://github.com/GoHighLevel/highlevel-api-docs/blob/main/apps/locations.json),
  read 2026-11-04; [reference page](https://marketplace.gohighlevel.com/docs/ghl/locations/create-location)).
  A HighLevel API overview says OAuth and Private Integration Tokens work on all plans
  ([help article](https://help.gohighlevel.com/support/solutions/articles/48001060529-highlevel-api-documentation));
  that's about the token types, not this endpoint, so the plan gate stands until tried.
- **A Private Integration Token at agency level** is the right token type: up to 20 per agency,
  scopes picked when made, under Agency Settings → Private Integrations (Labs if hidden)
  ([HighLevel](https://help.gohighlevel.com/support/solutions/articles/155000003054-private-integrations-everything-you-need-to-know);
  [developer docs](https://marketplace.gohighlevel.com/docs/Authorization/PrivateIntegrationsToken/)).
  The agency token already in `vapi-n8n-ghl/.env` is a PIT (`pit-…`); its scopes weren't read.
- **Fields at creation** (`CreateLocationDto`): `name` and `companyId` required; `phone`,
  `address`, `city`, `state`, `country`, `postalCode`, `website`, `timezone`, `prospectInfo`
  (first and last name, email), `settings`, `social`, **`twilio` (`sid`, `authToken`)**,
  `mailgun`, and **`snapshotId`**, which loads a snapshot at creation. `PUT /locations/{id}`
  takes the same fields later.
- **No legal name field.** Neither create nor update carries the Business Profile's legal name.
  Under ADR 0002 that doesn't matter: A2P is registered in Twilio, and GHL's legal name serves
  only LC Phone's Trust Center (work-overview ticket 01). The public business name goes in `name`.

## 2. What a sub-account costs, and the limits

From HighLevel's [pricing page](https://www.gohighlevel.com/pricing) and its
[Agency Pro upgrade article](https://help.gohighlevel.com/support/solutions/articles/48001180534-how-to-upgrade-to-highlevel-s-agency-pro-plan-497-saas-plan-)
(read through search, 2026-11-04):

| Plan | Price | Sub-accounts | API |
|---|---|---|---|
| Starter | $97/mo | **3** | basic |
| Unlimited | $297/mo | unlimited | "Basic API Access" |
| Agency Pro | $497/mo | unlimited | "Advanced API Access", "Automated Sub-Account Creation", SaaS mode |

- **Royal Bully has 3 sub-accounts today** (Flying Cow Roofing, John's Roofing, Royal Bully
  Agency; `GET /locations/search`, 2026-11-04). On Starter, a fourth is refused.
- **Which plan Royal Bully is on isn't recorded** in any repo. Only the agency owner (Michael)
  sees Agency Billing.
- A sub-account has no fee of its own on Unlimited or Agency Pro; usage (phone, email, AI add-ons
  billed per sub-account) is extra. Phone usage stays in our Twilio under ADR 0002.

## 3. Guards against stray or duplicate sub-accounts

What HighLevel gives:

- **The API has no duplicate check or idempotency key.** `GET /locations/search` filters only by
  `email`, with `skip`, `limit` and `order`; a name or phone match has to be done by listing them
  all (3 today) and comparing.
- **Deleting by API is closed to us.** `DELETE /locations/{id}` needs
  `locations.internal-access-only` (HighLevel's own apps), with a `deleteTwilioAccount` flag. A
  mistaken one is removed by hand: Sub-Accounts → Actions → Delete, after disconnecting Twilio,
  Mailgun, Facebook and Google; **undoable for 24 hours**, then permanent. Pausing is the softer
  option ([HighLevel](https://help.gohighlevel.com/support/solutions/articles/48001184862-how-to-delete-a-subaccount-location)).
- Agency Pro's SaaS mode creates sub-accounts automatically on a client's signup; that's the
  opposite of what's wanted here.

## 4. After creation, for a client on our Twilio

- **Link the client's own Twilio subaccount** (ADR 0002: one-to-one). `POST /locations/` accepts
  `twilio.sid` and `twilio.authToken`, so the link can be set at creation instead of ticket 02's
  hand step (Phone Integration → Sub Account Settings → Update Credentials). Never the main SID:
  HighLevel says a location needs a subaccount SID, or calls from the mobile app break
  ([HighLevel](https://help.gohighlevel.com/support/solutions/articles/48001172952-call-disconnected-in-mobile-app-only)).
- **The Twilio subaccount is made in Twilio** (`POST /2010-04-01/Accounts`,
  [Twilio](https://www.twilio.com/docs/iam/api/subaccounts)), not by GHL: the agency's
  "Automatically create sub account" box is unchecked and disabled (phone-provider ticket 05),
  and GHL's "Create Sub-Account" in Update Credentials is a manual action. That step made
  `ACd0b2…` on 2026-10-29.
- **Numbers:** buy them in the client's Twilio subaccount so they sync to its location
  ([HighLevel](https://help.gohighlevel.com/support/solutions/articles/48001219820-buying-a-twilio-number-in-your-own-twilio-account-connected-to-highlevel)).
  Importing a number GHL doesn't own hands it the number's webhooks (phone-provider ticket 03).
- **A2P stays in Twilio** (ticket 01). GHL doesn't register it or show its status for
  Twilio-connected sub-accounts.
- **Closing works only on each side.** GHL can't close an externally managed Twilio subaccount;
  close it in Twilio, which deletes it 30 days later if auto-delete is on
  ([HighLevel](https://help.gohighlevel.com/support/solutions/articles/155000005822-why-you-can-t-delete-a-twilio-subaccount-from-the-highlevel-);
  phone-provider ticket 11).

## Recommendation: the guards

1. **Find out the plan first.** If it's Starter or Unlimited, `POST /locations/` is refused or
   capped, and the "one click" is a prefilled copy sheet for Stefan to paste into GHL's own Add
   Sub-Account. Only Agency Pro makes the API route real. Michael reads Agency Billing.
2. **Only on Stefan's go, one client at a time**, from that client's page in Leads Dashboard.
3. **Refuse unless:** the client is active, the facts the build needs are verified (ticket 03),
   no GHL sub-account is linked to the client yet, and no existing location matches its name,
   phone or website (list all and compare).
4. **Dry run, then confirm:** show the exact body (secrets masked) and the snapshot; create only
   after "yes".
5. **Record before and after:** write the attempt on the client first and the new location id
   straight after. On a timeout, search before retrying, since the API won't de-duplicate.
6. **Read back** the new location (`GET /locations/{id}`) and show it next to the facts.
7. **Undo is by hand:** GHL's Delete, within 24 hours, with Twilio disconnected first; the Twilio
   subaccount closed in Twilio separately.

Nothing here contradicts ADR 0002; creating with `twilio` credentials is ADR 0002's one-to-one
link done at creation.
