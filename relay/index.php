<?php
// The CallSling relay (ADR 0001). CallSling answers its API only from addresses it has approved,
// and Lovable Cloud has none, so the app's API requests come here, to our server, and go on to
// CallSling unchanged. It keeps nothing and decides nothing: all logic lives in the app.

// The tests point it at a fake CallSling; on our server nothing sets this.
$upstream = getenv('CALLSLING_RELAY_UPSTREAM') ?: 'https://callsling.com/api/';

// The relay's own refusals carry its marker, so the app can tell "our server refused" from
// anything CallSling says.
function refuse(int $status, string $reason): void
{
    http_response_code($status);
    header('X-CallSling-Relay: refused');
    header('Content-Type: application/json');
    echo json_encode(['relay' => 'refused', 'reason' => $reason]);
    exit;
}

// The secret was generated on the server, in a file beside the docroot, so it is never served.
$secret = trim((string) @file_get_contents(dirname(__DIR__) . '/callsling-relay.secret'));
if ($secret === '') {
    refuse(500, 'The relay has no secret set on the server');
}
if (!hash_equals($secret, (string) ($_SERVER['HTTP_X_CALLSLING_RELAY_SECRET'] ?? ''))) {
    refuse(401, 'Missing or wrong relay secret');
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    refuse(405, 'Only POST is relayed');
}
// One endpoint name and nothing else (no further path, no query), so only CallSling's API is
// reachable through it.
if (!preg_match('~^/([a-z0-9]+(?:-[a-z0-9]+)*)$~', $_SERVER['REQUEST_URI'], $match)) {
    refuse(404, 'Not a CallSling API endpoint');
}
$endpoint = $match[1];

$curl = curl_init($upstream . $endpoint);
curl_setopt_array($curl, [
    CURLOPT_POST => true,
    CURLOPT_POSTFIELDS => file_get_contents('php://input'),
    // Only the API key and the body's type go on: never the relay secret or anything else sent here.
    CURLOPT_HTTPHEADER => [
        'AuthorizationToken: ' . ($_SERVER['HTTP_AUTHORIZATIONTOKEN'] ?? ''),
        'Content-Type: ' . ($_SERVER['CONTENT_TYPE'] ?? ''),
    ],
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_TIMEOUT => 50,
]);
$body = curl_exec($curl);
if ($body === false) {
    http_response_code(502);
    header('X-CallSling-Relay: unreachable');
    header('Content-Type: application/json');
    echo json_encode(['relay' => 'unreachable', 'reason' => 'CallSling did not answer: ' . curl_error($curl)]);
    exit;
}

// CallSling's status and body, unchanged.
http_response_code(curl_getinfo($curl, CURLINFO_RESPONSE_CODE));
header('X-CallSling-Relay: forwarded');
$type = curl_getinfo($curl, CURLINFO_CONTENT_TYPE);
if ($type) {
    header('Content-Type: ' . $type);
}
echo $body;
