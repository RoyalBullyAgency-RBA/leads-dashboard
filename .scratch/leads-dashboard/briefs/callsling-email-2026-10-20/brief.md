# Read CallSling's newest emails in general@royalbully.net

Stefan says a new email arrived from CallSling (Sling), probably saying our API access is
authorised. Read it, and anything else new from them, and bring it back verbatim.

## How to get there

Follow royal-bully-ops `docs/agents/sources.md`, "Opening general@royalbully.net": open WHM
`https://173-214-169-34.cprapid.com:2087` in Chrome → List Accounts → royalbully.net → cPanel →
Email Accounts → general@royalbully.net → Check Email (Roundcube). If WHM shows a sign-in page,
check once a minute for up to 10 minutes for Stefan to sign in; you never sign in yourself. If
he hasn't by then, stop and say so.

In Roundcube, type `sling` in the search bar and run the search (all folders if the option is
there; don't save the search).

## What to bring back

Context: Zendesk request 14046, `[Sling] Re: API access blocked: "Your server IP is not
authorized"`. Our last reply went out 2026-10-19 08:53 server time, asking them to allow
173.214.169.34 and listing sample inbound calls and texts whose webhooks never arrived
(`.scratch/leads-dashboard/research/callsling-support-2026-10-19.md` has what we already have;
don't repeat those).

1. The list of search results: date, from, subject, Roundcube UID for each, newest first.
2. For every message received after 2026-10-19 08:53: the full body, verbatim (the new part,
   not the quoted history), with date, from, to, cc, subject and UID. Duplicates: say they are
   duplicates and give both UIDs.
3. Specifically, whatever they say about: API access / IP allowlisting (is 173.214.169.34
   enabled?), the API base URL, keys or docs they mention, and webhooks (why the inbound call
   and text events weren't delivered, any change on their side, any test they ran).
4. Any links in those messages (URL text only; don't follow them).

Read-only as always: don't reply, mark, move, flag or delete anything.
