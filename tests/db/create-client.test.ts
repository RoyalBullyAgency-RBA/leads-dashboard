import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { it, expect } from "vitest";
import { local, newUser } from "../support/database";
import { onTeam } from "../team";

it("checks current permissions, versions and all claims before creating a client", async () => {
  const { url, secretKey } = local();
  const admin = createClient<Database>(url, secretKey);
  const { id, db } = await newUser();
  const name = "Solar " + id;
  const free = id + "-free";
  await admin
    .from("callsling_companies")
    .insert([free, id].map((company_id) => ({ company_id, company_name: name })))
    .throwOnError();
  const create = (ids: string[], business = name) =>
    db
      .rpc("create_client", { business, claims: ids.map((company) => ({ company, version: 0 })) })
      .throwOnError();
  await onTeam(id, "Sam", "admin");
  const other = (await create([id], name + " other")).data;
  for (const ids of [
    [free, id],
    [free, "missing"],
    [free, free],
  ])
    expect((await create(ids)).data).toBe("stale");
  expect(
    (
      await admin
        .from("callsling_companies")
        .select("client_id")
        .eq("company_id", id)
        .single()
        .throwOnError()
    ).data.client_id,
  ).toBe(other);
  await admin
    .from("callsling_companies")
    .update({ client_id: null })
    .eq("company_id", id)
    .throwOnError();
  expect((await create([id])).data).toBe("stale");
  expect((await create([], " \t ")).data).toBe("blank");
  const results = await Promise.all([
    create([free]),
    create([free], "  " + name.toUpperCase() + " "),
  ]);
  expect(results.map((r) => r.data)).toContain("duplicate");
  const client = results.find((r) => r.data !== "duplicate")?.data ?? "";
  expect(
    (await db.from("clients").select("*").eq("id", client).single().throwOnError()).data,
  ).toMatchObject({ active: true, jobs_access: "none", jobs_intake: "unknown" });
  const audit = () =>
    db.from("client_creations").select("*").eq("client_id", client).throwOnError();
  expect((await audit()).data).toMatchObject([{ actor: id, companies: [free] }]);
  await admin
    .from("teammates")
    .update({ role: "member", version: 2 })
    .eq("user_id", id)
    .throwOnError();
  expect((await create([], name + " denied")).data).toBe("denied");
  expect((await audit()).data).toEqual([]);
});
