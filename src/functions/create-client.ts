import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { must } from "@/server/db";
import { someone } from "@/server/session";
import { failure, success } from "@/lib/result";

const claim = z.object({ company: z.string(), version: z.number().int() });
const option = claim.extend({
  name: z.string(),
  owner: z.string().nullable(),
  numbers: z.array(z.string()),
  calls: z.number(),
  texts: z.number(),
});
export const companyCatalog = createServerFn({ method: "GET" }).handler(async () => {
  const { db } = await someone();
  return z.array(option).parse(must(await db.rpc("company_catalog")));
});

export const createClient = createServerFn({ method: "POST" })
  .validator(z.object({ business: z.string().trim(), claims: z.array(claim) }))
  .handler(async ({ data }) => {
    const { db } = await someone();
    const result = must(await db.rpc("create_client", data));
    switch (result) {
      case "blank":
        return failure({ code: result, message: "Enter a business name." });
      case "denied":
        return failure({ code: result, message: "Only owners and admins can create clients." });
      case "duplicate":
        return failure({ code: result, message: "A client with that name already exists." });
      case "stale":
        return failure({
          code: result,
          message: "Company links changed. Review the selection and try again.",
        });
      default:
        return success(z.guid().parse(result));
    }
  });
