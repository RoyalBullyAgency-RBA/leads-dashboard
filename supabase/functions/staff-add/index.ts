// Adds someone to the staff list from the Staff page (#241; _shared/staff-add.ts). Only staff can
// call it: the gateway's JWT check also passes the project's public key, so the handler checks the
// caller itself. It creates or invites accounts with the service role, which the browser never has.
import { createClient } from "npm:@supabase/supabase-js@2";
import { handleStaffAdd } from "../_shared/staff-add.ts";
import { whoIs } from "../_shared/staff-db.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve((request) =>
  handleStaffAdd(request, {
    whoIs: whoIs(db),
    addExisting: async (email, addedBy) => {
      const { data, error } = await db.rpc("add_staff", { person_email: email, added_by: addedBy });
      if (error) throw error;
      const row = (data as { staff_user: string; added: boolean; confirmed: boolean }[] | null)?.[0];
      return row ? { added: row.added, confirmed: row.confirmed } : null;
    },
    create: async (email, password) => {
      const { error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
      if (error) throw error;
    },
    invite: async (email, redirectTo) => {
      const { error } = await db.auth.admin.inviteUserByEmail(email, redirectTo ? { redirectTo } : undefined);
      if (error) throw error;
    },
  }),
);
