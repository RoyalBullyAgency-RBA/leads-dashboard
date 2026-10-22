# Test whether CallSling now accepts API requests from our WHM server

CallSling says (2026-10-20 03:36 EDT) they enabled API access for 173.214.169.34, the outgoing
IPv4 of our WHM server `server.royalbully.net`. Before that, every endpoint answered 403 "Your
server IP is not authorized". Find out whether that answer has changed, **without using our API
key** (it's a secret only Stefan handles).

## Authorised for this run (Stefan, 2026-10-20)

In WHM `https://173-214-169-34.cprapid.com:2087` → Terminal (the same Terminal you used on
2026-10-19 for `curl -4 https://ifconfig.me/ip`), run exactly these three commands and nothing
else. They send no key and change nothing.

```sh
curl -4 -s https://ifconfig.me/ip; echo
curl -4 -s -w '\nHTTP %{http_code}\n' -X POST https://callsling.com/api/all-calls -H 'content-type: application/json' -d '{"page":1,"per_page":1,"date_range":"today"}'
curl -4 -s -w '\nHTTP %{http_code}\n' -X POST https://callsling.com/api/all-calls -H 'content-type: application/json' -H 'AuthorizationToken: Token api_key=not-a-real-key' -d '{"page":1,"per_page":1,"date_range":"today"}'
```

If WHM shows a sign-in page, check once a minute for up to 10 minutes for Stefan to sign in;
never sign in yourself. If he hasn't by then, stop and say so.

## What to bring back

- Each command's full output, verbatim (status code and body). If a body is long, the first
  500 characters.
- Your reading: is the "Your server IP is not authorized" 403 gone (for example, now an
  invalid-key or missing-key answer)? Say how sure you are, and what else could explain it.
