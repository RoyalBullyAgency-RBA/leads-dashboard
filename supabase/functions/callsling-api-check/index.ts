// Tries the CallSling API key (a Lovable Cloud secret) against /api/all-calls and records
// CallSling's own answer, so the dashboard shows why a key fails (in 2026-10, an IP allowlist: #1)
// rather than a guess.
// Only signed-in users can call it: the gateway's JWT check also passes the project's public key,
// so the handler checks for a real user itself. No call data is kept.
import { createClient } from "npm:@supabase/supabase-js@2";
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

  const apiKey = readSecret((name) => Deno.env.get(name), API_KEY_SECRET);
  if (!apiKey) return json(400, { error: `No API key set in Lovable yet (secret ${API_KEY_SECRET})` });

  let status = 0;
  let message: string;
  try {
    // Header and body as the reports app's working calls used them (#1).
    const response = await fetch("https://callsling.com/api/all-calls", {
      method: "POST",
      headers: { AuthorizationToken: `Token api_key=${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ page: 1, per_page: 1, date_range: "today" }),
    });
    status = response.status;
    message = redactKey(describe(status, await response.text()), apiKey);
  } catch (cause) {
    message = `Could not reach CallSling: ${cause instanceof Error ? cause.message : String(cause)}`;
  }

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

// CallSling's own message when it gives one; never the call data.
function describe(status: number, body: string): string {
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
