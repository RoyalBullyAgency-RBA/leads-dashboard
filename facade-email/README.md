# The Facade email copy

Each Facade email keeps its forward to the Client's Own email, untouched. Our mail servers
(rb-server and rb-dedi) will also hand the app a copy of every message, through `copy.php` here,
added as a second destination next to the forward (spec #199). The app keeps the copy word for
word and sends nothing, so it is never in the delivery path. Nothing is installed on a server yet
(#200); the server tickets under #199 do that, by hand, with Stefan's go-ahead.

## The pieces

| Piece | Where | What it does |
|---|---|---|
| `copy.php` | here; later on each server | Reads the message Exim pipes to it, posts it unchanged with the envelope recipient, exits 0 when stored, 75 (try again) otherwise, and never writes output |
| `facade-email-copy` | `supabase/functions/` (handler in `_shared/facade-email-copy.ts`) | The public intake: checks the secret, keeps the copy, answers 200 only once it is kept |
| `facade_email_copies` | `supabase/migrations/*_facade_email_copies.sql` | One row per copy: raw bytes (or a path in the `facade-email-copies` bucket over 1 MiB), envelope recipient, Client |
| Health's Facade email copy row | `check_facade_email_health()` | Last copy received, last refusal, copies to unknown domains |

## The intake's request

`POST https://qvlbxkbnzshkpoogcdil.supabase.co/functions/v1/facade-email-copy?recipient=<envelope recipient>`
with the raw message as the body (`Content-Type: message/rfc822`) and the servers' shared secret
in `X-Facade-Email-Secret`.

| Answer | Meaning | The script exits |
|---|---|---|
| 200 with `X-Facade-Email-Copy: stored` | Kept, or already kept (a retried delivery) | 0 |
| 401 | No secret, or not the one in Lovable Cloud; recorded as the last refusal | 75 |
| 503 | No secret set in Lovable Cloud yet; recorded as the last refusal | 75 |
| 400 / 413 | No recipient or an empty message / over 50 MiB; recorded as the last refusal | 75 |
| 500 | Couldn't be kept (database or storage); not a refusal | 75 |

A copy is known by its bytes' SHA-256 and its envelope recipient: the same delivery again is kept
once. Its Client is the one with that exact Facade email, else the one Client whose Facade emails
use the recipient's domain (a catch-all's made-up address). A domain no Client uses, or two
Clients share, is kept with no Client and counted on Health.

## Setup in Lovable Cloud (Stefan)

- **Secret `FACADE_EMAIL_COPY_SECRET`**: set it in Lovable Cloud's secrets. Until it is set, the
  intake refuses every copy with 503 and Health shows the refusal. The same value goes in
  `copy.secret` beside `copy.php` on each server, so it is generated once, on a server, and never
  printed or pasted into a chat, as the relay secret was (`relay/README.md`).
- Apply `*_facade_email_copies.sql`, then `*_facade_email_copies_timer.sql`, through the Lovable
  connector's `query_database` (`docs/agents/lovable-cloud.md`, The Facade email copy).
- Ask Lovable to deploy the new function `facade-email-copy` unchanged. Deployed, it answers a
  `GET` with its own 405 "Only POST is accepted"; missing, it answers 404.

## On the servers (later tickets, not done yet)

- Install `copy.php` and `copy.secret` (mode 600, owned by the account that runs the pipe) outside
  `public_html`, and pipe to it as `|/usr/local/bin/php -q /path/to/copy.php` next to each Facade
  email's forward. It needs PHP with curl, which both servers have for the relay.
- Confirm which of Exim's `RECIPIENT`, or `LOCAL_PART` and `DOMAIN`, carries the original Facade
  address for a forwarder's pipe; the script reads `RECIPIENT` first.
- The catch-all has to forward and copy at once without touching its forward (#199); if no way
  works, it goes to Stefan.
- Check each switch-on by hand: a test email to the Facade address and to a made-up address must
  reach the Client's Own email unchanged and show on Health as the last copy.

## Tests

`src/test/facade-email-copy.test.ts` (the intake handler) and
`src/test/facade-email-copy-script.test.ts` (the script, run with `php` against a stub intake;
needs `php` with curl on the PATH). The database's side is in `scripts/check-migrations.mjs`.
