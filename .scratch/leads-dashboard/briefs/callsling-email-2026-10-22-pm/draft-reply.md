To: support+idMEXEPE-E66K2@sling.zendesk.com (reply to UID 29545)
From: general@royalbully.net
Subject: Re: [Sling] Re: API access blocked: "Your server IP is not authorized"

---BODY---
Hello Brandon,

Thank you for the detailed answers, the new payload page, and the text fix.

API: resolved on our side, thank you. Our server at 173.214.169.34 reads calls through the API with our key.

Texts: confirmed working. We sent a test text to +1 972-846-9992 today at 11:54:17 UTC, and your webhook delivered it at 11:54:20 UTC as "user.text" (sms_id 4732298).

Calls: one thing still doesn't match. Busy and no-answer calls never reach our webhook, including one placed after today's fix:
- 43335944 and 43335963 (17 Oct, inbound, busy, 0 seconds)
- 43349111 (22 Oct, 11:32 UTC, inbound, no-answer, 0 seconds)

Every completed call has arrived. Missed calls arrive too, but as "completed" with a duration:
- 43338422 (19 Oct): Call Reports say Missed, 0 seconds; the webhook said completed, 25 seconds
- 43346176 (21 Oct): Call Reports say Missed, 0 seconds; the webhook said completed, 16 seconds

Could you tell us:
1. You named the busy-call event "user.calls" with "calls.call_status". Every call delivery we have received, and your new payload page, use "user.call" with a "call" object. Is "user.call" right for busy calls too?
2. Should busy and no-answer calls be sent? Could you check your delivery log for 43335944, 43335963 and 43349111 and tell us whether anything was sent, and what response it got?
3. On every completed inbound call, the webhook's duration is 2 to 28 seconds longer than Call Reports (43336926: 16 seconds in Call Reports, 44 in the webhook). Is this part of the fix due next week?
4. Your page says a call can produce several status updates. We have only ever received one delivery per call. After the fix, will we receive each update, or only the final one?
5. Your page mentions a 1-second timeout and no retries. Our endpoint can take a little over a second when it has been idle, though it has stored every delivery so far. Would a timeout on your side stop anything else, such as later updates for the same call?

Resend: yes, please, but after the call fix is released, so the resent calls carry the corrected status and duration. Please resend 17 Oct up to the release date, and let us know when it is out.

Best regards,
Michael
---END---
