// Loads the CallSling history copy of 2026-10-20 (#65) into the app (#68): the copy's pages are
// posted a few at a time by scripts/load-callsling-history.mjs, and their rows stored as received.
// Only signed-in users can call it: the gateway's JWT check also passes the project's public key,
// so the handler checks for a real user itself.
import { createClient } from "npm:@supabase/supabase-js@2";
import { handleHistoryLoad } from "../_shared/callsling-rows.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve((request) =>
  handleHistoryLoad(request, {
    signedIn: async (token) => {
      const { data } = await db.auth.getUser(token);
      return Boolean(data.user);
    },
    store: async (rows) => {
      const { data, error } = await db.rpc("store_callsling_api_rows", { rows });
      if (error) throw error;
      return Number(data);
    },
  }),
);
