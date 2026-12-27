import { createServerFn } from "@tanstack/react-start";
import { everyRow } from "@/server/db";
import { someone } from "@/server/session";

export const directory = createServerFn({ method: "GET" }).handler(async () => {
  const { db } = await someone();
  // Page both lists independently so the API's row cap cannot truncate nested links.
  const [clients, companies] = await Promise.all([
    everyRow(() =>
      db.from("clients").select("id,name", { count: "exact" }).order("name").order("id"),
    ),
    everyRow(() =>
      db
        .from("callsling_companies")
        .select("client_id,company_name", { count: "exact" })
        .not("client_id", "is", null)
        .order("company_name")
        .order("company_id"),
    ),
  ]);
  const links = new Map<string, string[]>();
  for (const { client_id, company_name } of companies) {
    if (!client_id) continue;
    const names = links.get(client_id) ?? [];
    names.push(company_name);
    links.set(client_id, names);
  }
  return { cards: clients.map((client) => ({ ...client, companies: links.get(client.id) ?? [] })) };
});
