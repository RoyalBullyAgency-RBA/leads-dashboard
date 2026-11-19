// Transcribes a call's stored recording through Lovable's AI gateway, with one of the split
// test's three arms (#234; #235 reuses it for new calls). It stores nothing. Signed-in users
// only: the gateway's JWT check also passes the project's public key, so the handler checks for a
// real user itself. The logic is in ../_shared/transcribe-recording.ts.
import { createClient } from "npm:@supabase/supabase-js@2";
import { handleTranscribeRequest } from "../_shared/transcribe-recording.ts";

const BUCKET = "callsling-recordings";
const GATEWAY = "https://ai.gateway.lovable.dev/v1";
// Each gateway request; a part is at most ~25 minutes of audio.
const GATEWAY_TIMEOUT_MS = 280_000;

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const key = Deno.env.get("LOVABLE_API_KEY");

Deno.serve((request) =>
  handleTranscribeRequest(request, {
    signedIn: async (token) => {
      const { data } = await db.auth.getUser(token);
      return Boolean(data.user);
    },
    recording: async (callId) => {
      const { data, error } = await db.storage.from(BUCKET).download(callId);
      if (error) {
        // The storage client reports a missing object as an error; it is "none kept", not a fault.
        const status = (error as { status?: number; statusCode?: string }).status ??
          Number((error as { statusCode?: string }).statusCode);
        if (status === 404 || status === 400 || /not found/i.test(error.message)) return null;
        throw error;
      }
      return await data.arrayBuffer();
    },
    gateway: (path, body) => {
      if (!key) throw new Error("LOVABLE_API_KEY isn't set for this function");
      const form = body instanceof FormData;
      return fetch(`${GATEWAY}${path}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${key}`,
          ...(form ? {} : { "content-type": "application/json" }),
        },
        body: form ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
      });
    },
    now: () => Date.now(),
  }),
);
