// The gateway's JWT check also passes the project's public key, so the handler checks the caller.
import { rpc, serviceDb } from "../_shared/service-db.ts";
import { handleHistoryLoad } from "../_shared/callsling-rows.ts";
import { whoIs } from "../_shared/staff-db.ts";

const db = serviceDb();

Deno.serve((request) =>
  handleHistoryLoad(request, {
    whoIs: whoIs(db),
    store: async (rows) => Number(await rpc(db, "store_callsling_api_rows", { rows })),
  }),
);
