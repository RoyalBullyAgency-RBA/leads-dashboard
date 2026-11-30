// The gateway's JWT check also passes the project's public key, so the handler checks the caller.
import { rpc, serviceDb } from "../_shared/service-db.ts";
import { booleanIn, firstRowOf } from "../_shared/rows.ts";
import { handleStaffAdd } from "../_shared/staff-add.ts";
import { whoIs } from "../_shared/staff-db.ts";

const db = serviceDb();

Deno.serve((request) =>
  handleStaffAdd(request, {
    whoIs: whoIs(db),
    addExisting: async (email, addedBy) => {
      const row = firstRowOf(
        await rpc(db, "add_staff", { person_email: email, added_by: addedBy }),
      );
      return row
        ? { added: booleanIn(row, "added"), confirmed: booleanIn(row, "confirmed") }
        : null;
    },
    create: async (email, password) => {
      const { error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
      if (error) throw error;
    },
    invite: async (email, redirectTo) => {
      const { error } = await db.auth.admin.inviteUserByEmail(
        email,
        redirectTo !== null && redirectTo !== "" ? { redirectTo } : undefined,
      );
      if (error) throw error;
    },
  }),
);
