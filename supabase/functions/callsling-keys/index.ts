// Whether each CallSling key is set in Lovable Cloud's secrets, as a masked hint (and, for the
// API key, a fingerprint to match test results against); never the key. Signed-in
// users only: the gateway's JWT check also passes the project's public key, so the handler checks
// for a real user itself.
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  API_KEY_SECRET,
  SIGNATURE_KEY_SECRET,
  keyFingerprint,
  keyHint,
  readSecret,
} from "../_shared/callsling-keys.ts";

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
  return json(200, {
    signatureKeyHint: keyHint(readSecret(read, SIGNATURE_KEY_SECRET)),
    apiKeyHint: keyHint(apiKey),
    apiKeyFingerprint: await keyFingerprint(apiKey),
  });
});

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
}
