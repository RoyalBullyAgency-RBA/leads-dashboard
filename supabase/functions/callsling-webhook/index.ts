// Public webhook address for CallSling. Its credential is CallSling's signature, not a user
// sign-in, so JWT checking is off for it in supabase/config.toml.
import { createClient } from "npm:@supabase/supabase-js@2";
import { SIGNATURE_KEY_SECRET, readSecret } from "../_shared/callsling-keys.ts";
import { handleCallSlingWebhook } from "../_shared/callsling-webhook.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve((request) =>
  handleCallSlingWebhook(request, {
    signatureKey: async () => readSecret((name) => Deno.env.get(name), SIGNATURE_KEY_SECRET),
    store: async (delivery) => {
      const { error } = await db.from("callsling_deliveries").insert({
        content_type: delivery.contentType,
        headers: delivery.headers,
        body: delivery.body,
        body_base64: delivery.bodyBase64,
        payload: delivery.payload,
      });
      if (error) throw error;
    },
    refused: async (reason) => {
      const { error } = await db
        .from("callsling_connection")
        .update({ last_refused_at: new Date().toISOString(), last_refused_reason: reason })
        .eq("id", true);
      if (error) console.error("Could not record a refused delivery", error);
    },
  }),
);
