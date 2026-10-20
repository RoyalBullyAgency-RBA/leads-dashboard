# CallSling's API is reached through a relay on our WHM server

CallSling allows its API only from static IPs it has approved per account, and Lovable Cloud has
no fixed address, so the app sends every API request through a pass-through relay on
`server.royalbully.net` (173.214.169.34). The relay checks its own secret and forwards to
`callsling.com/api/*`. It keeps no data and makes no decisions: polling, merging and storage stay
in the app, where they're tested and versioned. A poller on the server was rejected because its
logic would live outside the repo. When the webhook and the API disagree about a call, the API's
version wins, because it matches CallSling's portal, while the webhook has sent `completed` for a
call the portal records as missed, and has never sent texts or busy calls (2026-10-20). If the
server's address changes, CallSling must approve the new one.

Decided by Stefan, 2026-10-21, in the grilling on #24.
