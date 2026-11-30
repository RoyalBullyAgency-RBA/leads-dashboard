import { createFileRoute } from "@tanstack/react-router";
import { LeadsPage } from "@/components/pages/client-leads";
import { leadsSearch } from "@/lib/client-search";

export const Route = createFileRoute("/_authed/clients/$clientId/")({
  head: () => ({ meta: [{ title: "Leads Dashboard" }] }),
  validateSearch: leadsSearch,
  component: LeadsPage,
});
