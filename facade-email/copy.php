<?php
// Facade email copy (#200, spec #199): an extra destination on each Facade email, next to its
// forward to the Client's Own email, piped from Exim as
//   |/usr/local/bin/php -q /path/to/copy.php
// It reads the whole message, posts it unchanged with its envelope recipient to the app's intake
// (supabase/functions/facade-email-copy), and makes no decisions (ADR 0001).
//
// Exim reads its exit code: 0 delivered, 75 try again later (for up to 4 days, then bounce). Any
// other code, and any output at all, bounces the mail to its sender. So it exits 0 only when the
// intake says the copy is stored, 75 for everything else, and never writes anything.
//
// The servers' shared secret is in copy.secret beside it. FACADE_EMAIL_COPY_URL and
// FACADE_EMAIL_COPY_TIMEOUT are for its tests only: Exim's pipe passes neither.

const DEFAULT_URL = 'https://qvlbxkbnzshkpoogcdil.supabase.co/functions/v1/facade-email-copy';
const DELIVERED = 0;
const TRY_AGAIN = 75;

ini_set('display_errors', '0');
ini_set('display_startup_errors', '0');
ini_set('log_errors', '0');
ini_set('html_errors', '0');
ini_set('memory_limit', '512M');
error_reporting(0);
ob_start();

// A fatal error or anything echoed still ends as "try again", silently.
$facadeEmailCopyExit = TRY_AGAIN;
register_shutdown_function(function () use (&$facadeEmailCopyExit) {
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    exit($facadeEmailCopyExit);
});

function facade_email_copy(): int
{
    $recipient = (string) getenv('RECIPIENT');
    if ($recipient === '' && getenv('LOCAL_PART') !== false && getenv('DOMAIN') !== false) {
        $recipient = getenv('LOCAL_PART') . '@' . getenv('DOMAIN');
    }
    if (strpos($recipient, '@') === false) {
        return TRY_AGAIN;
    }

    $secret = @file_get_contents(__DIR__ . '/copy.secret');
    $secret = $secret === false ? '' : trim($secret);
    if ($secret === '') {
        return TRY_AGAIN;
    }

    $raw = stream_get_contents(STDIN);
    if ($raw === false || $raw === '') {
        return TRY_AGAIN;
    }

    $url = getenv('FACADE_EMAIL_COPY_URL') ?: DEFAULT_URL;
    $timeout = (int) (getenv('FACADE_EMAIL_COPY_TIMEOUT') ?: 120);
    if (!function_exists('curl_init')) {
        return TRY_AGAIN;
    }

    $stored = false;
    $curl = curl_init($url . '?recipient=' . rawurlencode($recipient));
    curl_setopt_array($curl, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $raw,
        CURLOPT_HTTPHEADER => [
            'Content-Type: message/rfc822',
            'X-Facade-Email-Secret: ' . $secret,
            'Expect:',
        ],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_CONNECTTIMEOUT => min(20, $timeout),
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_HEADERFUNCTION => function ($curl, $line) use (&$stored) {
            if (preg_match('/^x-facade-email-copy:\s*stored\s*$/i', $line)) {
                $stored = true;
            }
            return strlen($line);
        },
    ]);
    $body = curl_exec($curl);
    $status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);

    return $body !== false && $status === 200 && $stored ? DELIVERED : TRY_AGAIN;
}

try {
    $facadeEmailCopyExit = facade_email_copy();
} catch (Throwable $error) {
    $facadeEmailCopyExit = TRY_AGAIN;
}
exit($facadeEmailCopyExit);
