// Public intake for our mail servers' Facade email copies (#200). Its credential is the servers'
// shared secret, not a user sign-in, so JWT checking is off for it in supabase/config.toml.
import { createClient } from "npm:@supabase/supabase-js@2";
import { readSecret } from "../_shared/callsling-keys.ts";
import { SECRET_NAME, handleFacadeEmailCopy } from "../_shared/facade-email-copy.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

Deno.serve((request) =>
  handleFacadeEmailCopy(request, {
    secret: async () => readSecret((name) => Deno.env.get(name), SECRET_NAME),
    keepLarge: async (path, raw) => {
      const { error } = await db.storage
        .from("facade-email-copies")
        .upload(path, raw, { contentType: "message/rfc822", upsert: true });
      if (error) throw error;
    },
    store: async (copy) => {
      const { data, error } = await db.rpc("store_facade_email_copy", {
        copy_sha256: copy.sha256,
        copy_recipient: copy.envelopeRecipient,
        copy_size: copy.sizeBytes,
        // PostgREST takes bytea as hex.
        copy_raw: copy.raw ? `\\x${hex(copy.raw)}` : null,
        copy_path: copy.storagePath,
      });
      if (error) throw error;
      if (data !== "stored" && data !== "repeat") throw new Error(`Unexpected answer ${JSON.stringify(data)}`);
      return data;
    },
    refused: async (reason) => {
      const { error } = await db.rpc("record_facade_email_refusal", { reason });
      if (error) throw error;
    },
  }),
);
