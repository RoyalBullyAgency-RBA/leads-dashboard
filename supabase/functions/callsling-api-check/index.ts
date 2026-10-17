// Tries the saved CallSling API key against /api/all-calls and records CallSling's own answer, so
// the dashboard shows why a key fails (in 2026-10, an IP allowlist: #1) rather than a guess.
// Only signed-in users can call it: the gateway's JWT check also passes the project's public key,
// so the handler checks for a real user itself. No call data is kept.
import { createClient } from "npm:@supabase/supabase-js@2";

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

  const { data, error } = await db.from("callsling_connection").select("api_key, api_key_set_at").single();
  if (error) return json(500, { error: error.message });
  if (!data.api_key) return json(400, { error: "No API key saved yet" });

  let status = 0;
  let message: string;
  try {
    // Header and body as the reports app's working calls used them (#1).
    const response = await fetch("https://callsling.com/api/all-calls", {
      method: "POST",
      headers: { AuthorizationToken: `Token api_key=${data.api_key}`, "content-type": "application/json" },
      body: JSON.stringify({ page: 1, per_page: 1, date_range: "today" }),
    });
    status = response.status;
    message = describe(status, await response.text());
  } catch (cause) {
    message = `Could not reach CallSling: ${cause instanceof Error ? cause.message : String(cause)}`;
  }

  // Only for the key that was tested: if a new key was saved meanwhile, this answer isn't its.
  const { data: saved, error: saveError } = await db
    .from("callsling_connection")
    .update({ api_checked_at: new Date().toISOString(), api_check_status: status, api_check_message: message })
    .eq("id", true)
    .eq("api_key_set_at", data.api_key_set_at)
    .select("id");
  if (saveError) return json(500, { error: `CallSling answered, but the result wasn't saved: ${saveError.message}` });
  if (!saved?.length) return json(409, { error: "The API key changed while it was being tested. Test it again." });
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
