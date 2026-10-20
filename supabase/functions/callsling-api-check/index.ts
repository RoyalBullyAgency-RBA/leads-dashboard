// Tries the CallSling API key (a Lovable Cloud secret) against /api/all-calls, through the relay
// on our server (ADR 0001), and records the answer, so the dashboard shows why a request fails
// (our server, or CallSling's own message) rather than a guess.
// Only signed-in users can call it: the gateway's JWT check also passes the project's public key,
// so the handler checks for a real user itself. No call data is kept.
import { createClient } from "npm:@supabase/supabase-js@2";
import { callCallSling, readRelay, type CallSlingAnswer } from "../_shared/callsling-api.ts";
import { API_KEY_SECRET, keyFingerprint, readSecret, redactKey } from "../_shared/callsling-keys.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });

  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const { data: user } = token ? await db.auth.getUser(token) : { data: { user: null } };
  if (!user.user) return json(401, { error: "Sign in first" });

  const read = (name: string) => Deno.env.get(name);
  const apiKey = readSecret(read, API_KEY_SECRET);
  if (!apiKey) return json(400, { error: `No API key set in Lovable yet (secret ${API_KEY_SECRET})` });
  const relay = readRelay(read);
  if ("missing" in relay) return json(400, { error: relay.missing });

  const answer = await callCallSling(
    "all-calls",
    { page: 1, per_page: 1, date_range: "today" },
    { relay, apiKey },
  );
  const status = answer.kind === "answered" || answer.kind === "refused" ? answer.status : 0;
  const message = redactKey(redactKey(describe(answer), apiKey), relay.secret);

  // Recorded with the tested key's fingerprint, so the page can tell when the secret has changed since.
  const { error: saveError } = await db
    .from("callsling_connection")
    .update({
      api_checked_at: new Date().toISOString(),
      api_checked_key_fingerprint: await keyFingerprint(apiKey),
      api_check_status: status,
      api_check_message: message,
    })
    .eq("id", true);
  if (saveError) return json(500, { error: `CallSling answered, but the result wasn't saved: ${saveError.message}` });
  return json(200, { status, message });
});

// CallSling's own message when it gives one; never the call data. A failure on our side of the
// relay starts "Our server", so the page doesn't put it down to CallSling.
function describe(answer: CallSlingAnswer): string {
  switch (answer.kind) {
    case "refused":
      return `Our server's relay refused the app (HTTP ${answer.status}): ${answer.reason}`;
    case "unreachable":
      return `Our server couldn't reach CallSling: ${answer.reason}`;
    case "no-relay":
      return answer.reason;
    case "answered":
      break;
  }
  const { status, body } = answer;
  let parsed: { message?: unknown; error?: unknown; status?: unknown } | null = null;
  try {
    parsed = JSON.parse(body);
  } catch {
    // not JSON
  }
  const said = typeof parsed?.message === "string" ? parsed.message : typeof parsed?.error === "string" ? parsed.error : null;
  if (status >= 200 && status < 300 && parsed?.status !== false && !parsed?.error) {
    return said ? `CallSling accepted the key: ${said}` : "CallSling accepted the key.";
  }
  return said ?? `CallSling answered ${status} without a message.`;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
}
