# The CallSling relay

CallSling answers its API only from addresses it has approved, and Lovable Cloud has no fixed
address, so the app's API requests go through this relay on `server.royalbully.net`.
CallSling approved the server's outgoing address on 2026-10-20 (Zendesk 14046). If the server's
address changes, CallSling must approve the new one.

`index.php` passes on only a POST to `/<endpoint>` (one CallSling API endpoint name) that
carries the relay secret in `X-CallSling-Relay-Secret`. It forwards the body, `AuthorizationToken`
(the API key) and `Content-Type` to `https://callsling.com/api/<endpoint>`, and nothing else, so
the secret is stripped. CallSling's status and body come back unchanged.

Every answer says where it came from in `X-CallSling-Relay`:

| Value         | Meaning                                                                                                                         | Body                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `forwarded`   | CallSling's own answer                                                                                                          | CallSling's, unchanged               |
| `refused`     | The relay refused: 403 plain HTTP, 401 missing or wrong secret, 404 not one endpoint, 405 not POST, 500 no secret on the server | `{"relay":"refused","reason":…}`     |
| `unreachable` | 502: CallSling didn't answer the relay                                                                                          | `{"relay":"unreachable","reason":…}` |

The app reads these in `supabase/functions/_shared/callsling-api.ts`. The relay writes nothing,
and `.user.ini` stops PHP from parsing a form or upload itself, so every body goes on unchanged
and nothing reaches PHP's temporary files. Apache's access log for the subdomain records each
request line (the endpoint), status and time, never a body or header.

Its tests are `src/test/callsling-relay.test.ts`. They run it with `php -S` in front of a fake
CallSling, with `.user.ini`'s settings passed in and `CALLSLING_RELAY_TEST_PLAIN_HTTP` set,
since PHP's own server speaks only plain HTTP. PHP's own server ignores `.htaccess`, so
`src/test/callsling-relay-apache.test.ts` runs the relay under Apache in Docker (`php:8.3-apache`)
and checks that every path, the docroot's own files included, gets the relay's refusal (#158).
It is skipped where Docker isn't running, except in CI.

## Where it runs

- `https://callsling-relay.royalbully.net`, a subdomain of the `royalbully` cPanel account on
  `server.royalbully.net`. The server has two addresses: the account's sites are served on
  **64.20.37.102**, and 173.214.169.34 serves only cPanel's default page. So the name points to
  64.20.37.102 (InterServer record 8963523, TTL 300, 2026-10-21). Requests to CallSling still
  leave from the address CallSling approved.
- Its certificate is Let's Encrypt's, from AutoSSL, which renews it.
- WHM is `https://server.royalbully.net:2087`. Its certificate names only that host, so the
  `173-214-169-34.cprapid.com` address fails in Chrome (2026-10-21).
- Docroot `/home/royalbully/public_html/callsling-relay.royalbully.net/` holds `index.php`,
  `.htaccess` and `.user.ini`. The server keeps subdomain docroots inside `public_html` (WHM's
  `publichtmlsubsonly` is on, seen 2026-10-21).
- The secret is in `/home/royalbully/callsling-relay.secret`, the account's home, outside
  `public_html` so it is never served. `index.php` reads it from two folders above itself. It is
  owned by `royalbully` with mode 600.
- In Lovable Cloud's secrets: `CALLSLING_RELAY_URL` (the address above) and
  `CALLSLING_RELAY_SECRET`. The API key stays only in `CALLSLING_API_KEY`.

## Installing or changing it

The server steps run over SSH, only with the server owner's go-ahead. Reads are `ssh rb-server`;
changes go through `scripts/rb-ssh.sh`, which locks so parallel jobs take turns:
`scripts/rb-ssh.sh rb-server royalbully` for steps 2–4 and `scripts/rb-ssh.sh rb-server server`
for step 5, since AutoSSL is shared. The DNS record is in InterServer's portal, which has no
command line, so it is done in a browser. The secret is generated on the server and never printed
or read by an agent; a person copies it into Lovable by hand (step 7).

1. **DNS:** add an A record `callsling-relay` to royalbully.net's zone, pointing to the address
   the `royalbully` account's sites are served on (64.20.37.102, above), not the server's main
   address.
2. **Subdomain**, on the server:

   ```sh
   uapi --user=royalbully SubDomain addsubdomain domain=callsling-relay rootdomain=royalbully.net dir=public_html/callsling-relay.royalbully.net
   ```

3. **Files:** write `index.php`, `.htaccess` and `.user.ini` from this folder into the docroot, owned by
   `royalbully`, mode 644. Then compare `sha256sum` of each with the repo's.
4. **Secret**, generated and never printed:

   ```sh
   (umask 077; openssl rand -hex 32 > /home/royalbully/callsling-relay.secret) && chown royalbully:royalbully /home/royalbully/callsling-relay.secret
   ```

5. **HTTPS:** run `/usr/local/cpanel/bin/autossl_check --user=royalbully`. Wait until
   `curl -sS -o /dev/null -w '%{http_code}\n' https://callsling-relay.royalbully.net/` prints
   `401` with no certificate error.
6. **Checks**, which need no API key:

   ```sh
   R=https://callsling-relay.royalbully.net
   curl -sS -i -X POST $R/all-calls | grep -i -e '^HTTP' -e '^x-callsling-relay'      # 401, refused
   curl -sS -i -X POST http://callsling-relay.royalbully.net/all-calls | grep -i -e '^HTTP' -e '^x-callsling-relay'   # 403, refused
   curl -sS -i $R/.user.ini | grep -i -e '^HTTP' -e '^x-callsling-relay'                 # 401, refused, not the file
   curl -sS -i -X POST -H @<(printf 'X-CallSling-Relay-Secret: %s' "$(cat /home/royalbully/callsling-relay.secret)") \
     -H 'Content-Type: application/json' -d '{"page":1,"per_page":1,"date_range":"today"}' $R/all-calls \
     | grep -i -e '^HTTP' -e '^x-callsling-relay' -e 'message'                         # forwarded, CallSling's no-key answer
   ```

   The last check sends no API key, so CallSling refuses it. A `forwarded` answer still shows
   that the relay reaches CallSling. A `500` with `refused` means PHP can't read the secret
   file, for example when it runs as `nobody` rather than `royalbully`.

7. **By hand:** a person with server access runs `cat /home/royalbully/callsling-relay.secret`,
   copies the secret into Lovable as `CALLSLING_RELAY_SECRET`, sets `CALLSLING_RELAY_URL`, then
   runs `clear`.
8. **The app's check:** on Health, "Check now" marks our server, the relay secret, CallSling's
   allowlist, the API key and the rate limit OK.

To change the secret, repeat steps 4 and 7.
