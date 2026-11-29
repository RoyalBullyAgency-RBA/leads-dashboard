// The gateway's JWT check also passes the project's public key, so the handler checks the caller.
import { serviceDb } from "../_shared/service-db.ts";
import { handleHistoryLoad } from "../_shared/callsling-rows.ts";
import { whoIs } from "../_shared/staff-db.ts";

const db = serviceDb();

Deno.serve((request) =>
  handleHistoryLoad(request, {
    whoIs: whoIs(db),
    store: async (rows) => {
      const { data, error } = await db.rpc("store_callsling_api_rows", { rows });
      if (error) throw error;
      return Number(data);
    },
  }),
);
