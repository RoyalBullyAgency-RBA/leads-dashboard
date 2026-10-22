# CallSling webhook payload documentation, read 2026-10-22

Raw text of https://callsling.com/webhook/payload-documentation.html (HTTP 200, 38,649 bytes), fetched by Claude with curl 2026-10-22 about 12:05 UTC; tags stripped, nothing else changed. Linked from Brandon's reply of 2026-10-22 (Zendesk 14046).

```text
Callsling · Webhook payload reference

Callsling / Webhook guide
Webhook payloads
Connect your webhook, explore sample events, and test your receiver.
Reviewed 22 October 2026 · All sample data is synthetic.

Signature Verification Guide ↗Test your webhookDeliveryField referenceCallsTextsEmailsVerify signatures
Test your webhook
Enter your receiver URL and its signing key, choose a sample, then send a test. Your key stays in this page’s memory and is used to sign the request; it is not saved or included in the request body.

Your webhook URLUse an endpoint you control that accepts test events.

Signature keyEnter the key exactly as configured, including any trailing = characters.

Sample event

Request body (editable JSON)Sample timestamps are refreshed when selected. All names, IDs, and message content are fictional.

Send test eventClear signature key
Having trouble? View the browser testing fix and PHP example.
Choose a sample to get started. No test has been sent.

Browser testing requirementsThis tester sends directly from your browser. For a receiver on another origin, allow this page’s origin through CORS, accept OPTIONS requests, allow POST, and allow the Content-Type and X-Signature headers. Opening this page does not send any requests.
Serve this guide over HTTPS (or localhost). Browsers block HTTP receivers from an HTTPS page. If CORS is unavailable, use the signed cURL examples below. A browser network error cannot confirm whether your receiver processed the request; check its logs before retrying.
The tester waits up to 10 seconds to show a response. Live Callsling webhook delivery has a 1-second overall timeout. Browser tests do not reproduce Callsling’s server network or redirect behavior.

How delivery works
In your Callsling webhook settings, enter your receiver URL, configure your signing key, enable the webhook, and choose the events you want to receive. Each event contains an event name, a timestamp, and a call, text, or email object.

FieldMeaning and actual behavior
calls_incoming / calls_outgoingevent: user.call; payload key: call
text_incoming / text_outgoingevent: user.text; payload key: text
email_incoming / email_outgoingevent: user.email; payload key: email

The notification type controls filtering but is not included in the JSON. Incoming and outgoing events share the same event name. Email has no direction field, so its envelope alone cannot identify the notification type.
Delivery is an HTTP POST with Content-Type: application/json and X-Signature. The signature is a hexadecimal HMAC-SHA256 of the exact JSON body using the configured secret as plain text (do not base64-decode it). cURL has a 1-second overall timeout, 2-second connect timeout, and up to five HTTP(S) redirects. There is no retry loop in this service.
Delivery logging stores the payload and notification type, then the response status, reason phrase, JSON-encoded headers, and body. Failures add code and getMessage. These log fields are not part of the outgoing webhook payload. An empty reason phrase is possible, including with HTTP/2.
Payload fields vary between event sources. IDs may be strings or numbers, and unavailable values may be null. Do not assume every event includes every optional field.

Field reference
Common envelope

FieldMeaning and actual behavior
eventuser.call, user.text, or user.email, derived from the notification type prefix.
timestampInteger Unix timestamp in seconds at envelope creation; not the original event date.
call / text / emailEvent details; the key matches the event name.

Call object

FieldMeaning and actual behavior
call_idCall record ID, sent as an integer by call callbacks.
caller_phone_numberOriginating phone number; passed through even for outbound calls.
call_dateCall creation date timestamp string; no timezone offset is appended.
call_statusCurrent call status from the callback or saved call record, depending on source; passed through, not an enforced enumeration.
call_durationCall duration (seconds, commonly a string); optional and may be omitted.
caller_city / caller_country / caller_stateCaller location; can be empty or null.
directionIncoming for incoming calls; outbound or Outbound for outbound calls.
recording_urlConstructed Callsling recording link or empty string; optional and may be omitted.
tracking_phone_numberDestination phone number; no direction-dependent swap is performed.
tracking_number_idTracking number ID cast to integer in production call callbacks.
company.company_name / company.company_idCompany-detail name and integer ID; optional and may be omitted.
campaign.campaign_name / campaign.campaign_idCampaign name and integer ID; optional and may be omitted.

Text object

FieldMeaning and actual behavior
sms_idInserted SMS record ID; may be a JSON number or string.
text_idOptional additional SMS ID on outbound events; may be omitted or null.
sender_city / sender_country / sender_stateSender location; often empty or null on outgoing paths.
sender_phone_numberInbound sender or outbound sending line.
text_bodyMessage content from smsBody. Outgoing paths may strip HTML.
text_dateMessage creation date formatted as Y-m-d H:i:s; no timezone offset in the value.
tracking_phone_numberInbound tracking line or outbound recipient. The field name does not imply it is always the tracking line.
tracking_number_idTracking number ID; may be a string or number.
directionIncoming for inbound; outbound for ordinary outgoing; incoming (lowercase) for automated outgoing replies in automated replies.

Email object

FieldMeaning and actual behavior
email_idInserted email record ID; type is not explicitly normalized.
phoneIncoming contact phone when available, otherwise empty string; always empty for the outgoing email flow.
idxAccount/user ID, included only by the incoming email flow; outgoing email omits it.
email_to / email_fromRecipient and sender strings; not converted into arrays.
subject / bodyFor both fields, only ASCII letters, digits, periods, spaces and hyphens remain for nonempty inputs. HTML markup is not preserved as HTML.

Explore sample events
Choose Use this sample to load an event into the tester above. Each sample also includes an optional signed cURL command for terminal testing. Configure your receiver with the same signing key you enter here.
The signature is computed from the exact request body. Test JSON uses readable whitespace; live events use compact JSON. Both verify correctly when checked against their original raw body.

Calls
You will receive call notifications on the webhook URL.

calls_incomingIncoming Call
An incoming call status update. Direction is Incoming. The recording link may be included for completed, recorded, or in-progress calls; the recording may still be processing.
Sample JSON
{
  "event": "user.call",
  "timestamp": 1792641600,
  "call": {
    "call_id": 1001,
    "caller_phone_number": "+12025550101",
    "call_date": "2026-10-22 12:00:00",
    "call_status": "completed",
    "call_duration": "42",
    "caller_city": "Example City",
    "caller_country": "US",
    "caller_state": "DC",
    "direction": "Incoming",
    "recording_url": "https://callsling.com/recording-1001",
    "tracking_phone_number": "+12025550102",
    "tracking_number_id": 2001,
    "company": {
      "company_name": "Example Company",
      "company_id": 3001
    },
    "campaign": {
      "campaign_name": "Example Campaign",
      "campaign_id": 4001
    }
  }
}
Test with signed cURLWEBHOOK_URL='http://127.0.0.1:8080/receive'
WEBHOOK_SECRET='test-only-secret'
payload=$(cat <<'JSON'
{
  "event": "user.call",
  "timestamp": 1792641600,
  "call": {
    "call_id": 1001,
    "caller_phone_number": "+12025550101",
    "call_date": "2026-10-22 12:00:00",
    "call_status": "completed",
    "call_duration": "42",
    "caller_city": "Example City",
    "caller_country": "US",
    "caller_state": "DC",
    "direction": "Incoming",
    "recording_url": "https://callsling.com/recording-1001",
    "tracking_phone_number": "+12025550102",
    "tracking_number_id": 2001,
    "company": {
      "company_name": "Example Company",
      "company_id": 3001
    },
    "campaign": {
      "campaign_name": "Example Campaign",
      "campaign_id": 4001
    }
  }
}
JSON
)
signature=$(printf '%s' "$payload" | WEBHOOK_SECRET="$WEBHOOK_SECRET" php -r 'echo hash_hmac("sha256", stream_get_contents(STDIN), getenv("WEBHOOK_SECRET"));')
curl --show-error --include --max-time 1 --connect-timeout 2 \
  --header 'Content-Type: application/json' \
  --header "X-Signature: $signature" \
  --data-binary "$payload" "$WEBHOOK_URL"

calls_outgoingOutbound Call
An outbound call notification includes call status, caller and destination numbers, and available duration, recording, company, and campaign details. Direction may be outbound or Outbound.
Sample JSON
{
  "event": "user.call",
  "timestamp": 1792641600,
  "call": {
    "call_id": 1001,
    "caller_phone_number": "+12025550101",
    "call_date": "2026-10-22 12:00:00",
    "call_status": "completed",
    "call_duration": "42",
    "caller_city": "Example City",
    "caller_country": "US",
    "caller_state": "DC",
    "direction": "outbound",
    "recording_url": "https://callsling.com/recording-1001",
    "tracking_phone_number": "+12025550102",
    "tracking_number_id": 2001,
    "company": {
      "company_name": "Example Company",
      "company_id": 3001
    },
    "campaign": {
      "campaign_name": "Example Campaign",
      "campaign_id": 4001
    }
  }
}
Test with signed cURLWEBHOOK_URL='http://127.0.0.1:8080/receive'
WEBHOOK_SECRET='test-only-secret'
payload=$(cat <<'JSON'
{
  "event": "user.call",
  "timestamp": 1792641600,
  "call": {
    "call_id": 1001,
    "caller_phone_number": "+12025550101",
    "call_date": "2026-10-22 12:00:00",
    "call_status": "completed",
    "call_duration": "42",
    "caller_city": "Example City",
    "caller_country": "US",
    "caller_state": "DC",
    "direction": "outbound",
    "recording_url": "https://callsling.com/recording-1001",
    "tracking_phone_number": "+12025550102",
    "tracking_number_id": 2001,
    "company": {
      "company_name": "Example Company",
      "company_id": 3001
    },
    "campaign": {
      "campaign_name": "Example Campaign",
      "campaign_id": 4001
    }
  }
}
JSON
)
signature=$(printf '%s' "$payload" | WEBHOOK_SECRET="$WEBHOOK_SECRET" php -r 'echo hash_hmac("sha256", stream_get_contents(STDIN), getenv("WEBHOOK_SECRET"));')
curl --show-error --include --max-time 1 --connect-timeout 2 \
  --header 'Content-Type: application/json' \
  --header "X-Signature: $signature" \
  --data-binary "$payload" "$WEBHOOK_URL"

Text
You will receive text notifications on the webhook URL.

text_incomingIncoming Text
Direction is exactly Incoming. No text_id or media/MMS URL is included in this webhook, even when the message contains media.
Sample JSON
{
  "event": "user.text",
  "timestamp": 1792641600,
  "text": {
    "sms_id": 5001,
    "sender_city": "Example City",
    "sender_country": "US",
    "sender_phone_number": "+12025550101",
    "sender_state": "DC",
    "text_body": "Synthetic webhook test",
    "text_date": "2026-10-22 12:00:00",
    "tracking_phone_number": "+12025550102",
    "tracking_number_id": 2001,
    "direction": "Incoming"
  }
}
Test with signed cURLWEBHOOK_URL='http://127.0.0.1:8080/receive'
WEBHOOK_SECRET='test-only-secret'
payload=$(cat <<'JSON'
{
  "event": "user.text",
  "timestamp": 1792641600,
  "text": {
    "sms_id": 5001,
    "sender_city": "Example City",
    "sender_country": "US",
    "sender_phone_number": "+12025550101",
    "sender_state": "DC",
    "text_body": "Synthetic webhook test",
    "text_date": "2026-10-22 12:00:00",
    "tracking_phone_number": "+12025550102",
    "tracking_number_id": 2001,
    "direction": "Incoming"
  }
}
JSON
)
signature=$(printf '%s' "$payload" | WEBHOOK_SECRET="$WEBHOOK_SECRET" php -r 'echo hash_hmac("sha256", stream_get_contents(STDIN), getenv("WEBHOOK_SECRET"));')
curl --show-error --include --max-time 1 --connect-timeout 2 \
  --header 'Content-Type: application/json' \
  --header "X-Signature: $signature" \
  --data-binary "$payload" "$WEBHOOK_URL"

text_outgoingOutbound Text
An outbound text notification includes the message, sending line, recipient, and creation date. text_id is an optional additional message ID. Unavailable sender location fields may be empty or null.
Sample JSON
{
  "event": "user.text",
  "timestamp": 1792641600,
  "text": {
    "sms_id": 5001,
    "sender_city": "",
    "sender_country": "",
    "sender_phone_number": "+12025550102",
    "sender_state": "",
    "text_body": "Synthetic webhook test",
    "text_date": "2026-10-22 12:00:00",
    "tracking_phone_number": "+12025550101",
    "tracking_number_id": 2001,
    "direction": "outbound",
    "text_id": 5001
  }
}
Test with signed cURLWEBHOOK_URL='http://127.0.0.1:8080/receive'
WEBHOOK_SECRET='test-only-secret'
payload=$(cat <<'JSON'
{
  "event": "user.text",
  "timestamp": 1792641600,
  "text": {
    "sms_id": 5001,
    "sender_city": "",
    "sender_country": "",
    "sender_phone_number": "+12025550102",
    "sender_state": "",
    "text_body": "Synthetic webhook test",
    "text_date": "2026-10-22 12:00:00",
    "tracking_phone_number": "+12025550101",
    "tracking_number_id": 2001,
    "direction": "outbound",
    "text_id": 5001
  }
}
JSON
)
signature=$(printf '%s' "$payload" | WEBHOOK_SECRET="$WEBHOOK_SECRET" php -r 'echo hash_hmac("sha256", stream_get_contents(STDIN), getenv("WEBHOOK_SECRET"));')
curl --show-error --include --max-time 1 --connect-timeout 2 \
  --header 'Content-Type: application/json' \
  --header "X-Signature: $signature" \
  --data-binary "$payload" "$WEBHOOK_URL"

Email
You will receive email notifications on the webhook URL.

email_incomingIncoming Email
Includes idx (account ID). phone is the extracted contact number or an empty string. Subject and body retain only ASCII letters, digits, periods, spaces, and hyphens. No direction or date field is added.
Sample JSON
{
  "event": "user.email",
  "timestamp": 1792641600,
  "email": {
    "email_id": 6001,
    "phone": "",
    "idx": 7001,
    "email_to": "tracking@example.com",
    "email_from": "sender@example.com",
    "subject": "Synthetic lead",
    "body": "Please contact our example team."
  }
}
Test with signed cURLWEBHOOK_URL='http://127.0.0.1:8080/receive'
WEBHOOK_SECRET='test-only-secret'
payload=$(cat <<'JSON'
{
  "event": "user.email",
  "timestamp": 1792641600,
  "email": {
    "email_id": 6001,
    "phone": "",
    "idx": 7001,
    "email_to": "tracking@example.com",
    "email_from": "sender@example.com",
    "subject": "Synthetic lead",
    "body": "Please contact our example team."
  }
}
JSON
)
signature=$(printf '%s' "$payload" | WEBHOOK_SECRET="$WEBHOOK_SECRET" php -r 'echo hash_hmac("sha256", stream_get_contents(STDIN), getenv("WEBHOOK_SECRET"));')
curl --show-error --include --max-time 1 --connect-timeout 2 \
  --header 'Content-Type: application/json' \
  --header "X-Signature: $signature" \
  --data-binary "$payload" "$WEBHOOK_URL"

email_outgoingOutgoing Email
Omits idx, sets phone to an empty string, and uses the requested sender/recipient addresses. Subject and body retain only ASCII letters, digits, periods, spaces, and hyphens.
Sample JSON
{
  "event": "user.email",
  "timestamp": 1792641600,
  "email": {
    "email_id": 6001,
    "phone": "",
    "email_to": "recipient@example.com",
    "email_from": "tracking@example.com",
    "subject": "Synthetic lead",
    "body": "Please contact our example team."
  }
}
Test with signed cURLWEBHOOK_URL='http://127.0.0.1:8080/receive'
WEBHOOK_SECRET='test-only-secret'
payload=$(cat <<'JSON'
{
  "event": "user.email",
  "timestamp": 1792641600,
  "email": {
    "email_id": 6001,
    "phone": "",
    "email_to": "recipient@example.com",
    "email_from": "tracking@example.com",
    "subject": "Synthetic lead",
    "body": "Please contact our example team."
  }
}
JSON
)
signature=$(printf '%s' "$payload" | WEBHOOK_SECRET="$WEBHOOK_SECRET" php -r 'echo hash_hmac("sha256", stream_get_contents(STDIN), getenv("WEBHOOK_SECRET"));')
curl --show-error --include --max-time 1 --connect-timeout 2 \
  --header 'Content-Type: application/json' \
  --header "X-Signature: $signature" \
  --data-binary "$payload" "$WEBHOOK_URL"

Fix browser testing errors
If you see “The browser could not read a response,” your receiver may need to allow browser requests (CORS). This is a browser rule; normal Callsling server-to-server webhooks do not require CORS. A network error can also mean a connection problem or a redirect.
Use HTTPS for both this page and your receiver. Enter the receiver’s final URL, without redirects.
If you manage the receiver, add the PHP example below at its very top, before database includes or any output. Replace the allowed origin with the origin shown here.
Open your browser’s Developer Tools → Network and send a test. For a different-origin receiver, the OPTIONS request should return 204 with Access-Control-Allow-Origin, Access-Control-Allow-Methods, and Access-Control-Allow-Headers. Your server or firewall must allow OPTIONS through to PHP.
If the receiver belongs to another service, ask its administrator to enable CORS or use a signed cURL example instead.
This page’s origin: Use the HTTPS scheme and domain where you opened this guide.
PHP receiver example
<?php
// Origin of the page containing the tester: scheme + host + optional port.
// Do not include a path or trailing slash.
$allowedOrigin = 'https://your-documentation-domain.com';
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';

if ($origin === $allowedOrigin) {
    header('Access-Control-Allow-Origin: ' . $allowedOrigin);
    header('Vary: Origin');
    header('Access-Control-Allow-Methods: POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, X-Signature');
}

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code($origin === $allowedOrigin ? 204 : 403);
    exit;
}

// Your existing database includes and signature verification go below.
// Keep checking X-Signature on POST requests.

Keep the CORS headers on POST responses too, including invalid-signature responses. CORS does not replace signature verification. If PHP is never reached, check your web server or firewall configuration.
The receiver may have processed your POST even if the browser cannot read its response. Check the receiver’s logs before retrying. If the response shows an HTTP status such as 400, the browser read it successfully; check the response body and signature verification instead.

Verify the signature in PHP
Read the raw request body before decoding JSON. PHP exposes the incoming X-Signature header as $_SERVER['HTTP_X_SIGNATURE']; HTTP_X_SIGNATURE is not the header name to send.

<?php
$secret = getenv('WEBHOOK_SECRET');
if ($secret === false || $secret === '') {
    http_response_code(500);
    exit('Receiver secret is not configured');
}
$raw = file_get_contents('php://input');
$received = $_SERVER['HTTP_X_SIGNATURE'] ?? '';
if ($raw === false || !hash_equals(hash_hmac('sha256', $raw, $secret), $received)) {
    http_response_code(400);
    exit('Invalid signature');
}
$data = json_decode($raw, true);
if (json_last_error() !== JSON_ERROR_NONE) {
    http_response_code(400);
    exit('Invalid JSON');
}
// Process or enqueue the verified event here.
http_response_code(200);
echo 'Webhook received';
For a loopback test, save the snippet as receiver.php in a separate local test directory and run WEBHOOK_SECRET='test-only-secret' php -S 127.0.0.1:8080 receiver.php there. The router accepts the example /receive path. A valid request returns 200; a changed body or wrong secret returns 400. Respond promptly within the sender’s overall timeout.

What to expect
Samples use fictional data. Your events may omit optional fields or include empty strings or null values. IDs may arrive as numbers or strings. A single call can produce multiple status updates; use its call_id together with the event status when processing updates.
Test events are sent only when you click Send test event. They do not create Callsling calls, texts, or emails, but your receiver may act on them. Use an endpoint intended for testing.

Callsling webhook reference · Reviewed against the source on 22 October 2026.

```
