Status: **partial**. CallSling documents SMS, recordings, forwarding and signed webhooks. Its external data contract and the cause of Royal Bully’s historical 403s remain unverified.

**Facts established**

| Question | Finding and evidence |
|---|---|
| Caller number, time, tracking number | The prior app expects `caller_phone_number`/`caller_number`, `call_date`/`start_time`, `tracking_number_id`, and `tracking_phone_number`/`tracking_number`. These are **consumer-code expectations**, not a verified CallSling response schema. [CallSlingTab.tsx:353–364](https://github.com/RoyalBullyAgency-RBA/call-sync-dash/blob/main/src/components/CallSlingTab.tsx#L353-L364) |
| Duration | The app expects `duration` or `call_duration`. Units and availability were not established. [CallSlingTab.tsx:401–405](https://github.com/RoyalBullyAgency-RBA/call-sync-dash/blob/main/src/components/CallSlingTab.tsx#L401-L405) |
| Recording | CallSling lists recording as a product feature; its official app release notes describe playing recordings. The prior app expects `recording_url`. External access, authentication, expiry and retention remain unknown. [CallSling plan](https://callsling.com/choose-payment.php), [official app listing](https://apps.apple.com/us/app/callsling/id1567538164), [field mapping](https://github.com/RoyalBullyAgency-RBA/call-sync-dash/blob/main/src/components/CallSlingTab.tsx#L361) |
| Transcript | No provider-supplied transcript was established. The prior app generates transcripts through Lovable’s AI gateway and caches them separately. [transcribe-audio:190–192](https://github.com/RoyalBullyAgency-RBA/call-sync-dash/blob/main/supabase/functions/transcribe-audio/index.ts#L190-L192), [gateway request:377–407](https://github.com/RoyalBullyAgency-RBA/call-sync-dash/blob/main/supabase/functions/transcribe-audio/index.ts#L377-L407) |
| Pushed or polled? | CallSling’s official guide documents signed incoming webhooks, but supplies no event/payload schema, timing, retries or replay contract. The prior app attempts polling through `POST /api/all-calls`. Neither mechanism was successfully tested against the account. [Webhook guide](https://callsling.com/webhook-document), [polling implementation](https://github.com/RoyalBullyAgency-RBA/call-sync-dash/blob/main/supabase/functions/auto-sync-calls/index.ts#L77-L104) |

The existing automatic poll requests **only page 1**, up to 10,000 calls, for the preceding 30 days. That implementation does not prove capture of every call. [auto-sync-calls:77–104](https://github.com/RoyalBullyAgency-RBA/call-sync-dash/blob/main/supabase/functions/auto-sync-calls/index.ts#L77-L104)

**Texts:** CallSling’s official developer listings explicitly advertise receiving SMS. Release notes describe individual message bubbles, SMS conversation pagination and association with a selected tracking number. Thus SMS exists in CallSling’s product; **every Royal Bully number being SMS-enabled, and each text being available through API/webhook, remain unverified**. [Google Play listing](https://play.google.com/store/apps/details?id=sec.sling.callsling), [App Store history](https://apps.apple.com/us/app/callsling/id1567538164)

**Forwarding:** CallSling documents forwarding numbers for tracking numbers and separately documents recording. Simultaneous Client forwarding plus external capture is plausible, but was not demonstrated for this account. [Official forwarding release notes](https://play.google.com/store/apps/details?id=sec.sling.callsling), [recording feature](https://callsling.com/choose-payment.php)

**The 403 finding**

The roadmap records 403s for calls, campaigns and tracking numbers; this is a historical report, not a failure reproduced in this run. [roadmap.md:10](https://github.com/RoyalBullyAgency-RBA/call-sync-dash/blob/b83ceeb92ead39b7cae1eea0537808288ac9c145/roadmap.md#L10)

There is a verified authentication discrepancy:

- `fetch-calls` uses `AuthorizationToken: Token api_key=…`.
- `auto-sync-calls` uses `Authorization: Bearer …`.

Both target `https://callsling.com/api/all-calls`. Which header is correct remains unknown. [fetch-calls:95–102](https://github.com/RoyalBullyAgency-RBA/call-sync-dash/blob/main/supabase/functions/fetch-calls/index.ts#L95-L102), [auto-sync-calls:90–97](https://github.com/RoyalBullyAgency-RBA/call-sync-dash/blob/main/supabase/functions/auto-sync-calls/index.ts#L90-L97)

I observed `CALLSLING_API_KEY` listed in this project’s **Lovable Cloud → Secrets**, dated October 3, 2025, on October 15, 2026 SGT. Its value was not retrieved. [Project secrets page](https://lovable.dev/projects/1bda8190-f24e-4658-ab0c-8f32c8b24b53?view=more&subview=cloud&section=secrets)

**Hypotheses:** incorrect authentication, an invalid/wrong key, permissions, plan entitlement or an incorrect endpoint remain possible. Evidence does not select among them. The public plan page states no API entitlement rule, so it does not justify upgrading. [Plan page](https://callsling.com/choose-payment.php)

**Checks and coverage**

- Examined the named glossaries, map, relevant issues, sources guide and relevant spec/audit references.
- Read all four named prior-art files; inspected the transcription implementation.
- Examined the official webhook guide, plan page and developer app listings. Searches covered API documentation, endpoint/header literals, 403, SMS, transcripts and forwarding. No public endpoint/schema reference was found.
- Account navigation redirected to sign-in. A later existing company page displayed 12 rows under “Today,” but opening My Account again redirected to sign-in; I did not treat that stale page as fresh account verification.
- Retrieved **zero call or SMS records**. No API request, sync, transcription, call, text, download or settings change was run. Existing logs were not obtained.

**Remaining uncertainty and recommended next step**

Once Stefan establishes an authenticated session outside this run, inspect Account → API Integration’s actual documentation, then test only its documented retrieval operations against one existing call and SMS. Capture sanitized status/error responses and field names. This is proposed work, **not performed**.

Stefan owns the behaviour question: **what must be stored before the Client’s phone rings—call-start metadata, or the completed call Message?** The consequence is whether asynchronous capture satisfies “store first.” My recommendation is to settle that wording after CallSling’s event timing and any forwarding gate are established.

I could not complete required tab cleanup: the interrupted session left the temporary **Lovable Cloud** and **GitHub transcribe-audio** tabs detached from automation. Recovery failed; those two tabs require manual closure. The additional recovery tab was closed.

An earlier automatic Lovable snapshot exposed a preview token. Subsequent output redacted it; no CallSling key value was retrieved or included here.