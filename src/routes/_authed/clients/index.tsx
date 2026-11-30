import { createFileRoute } from "@tanstack/react-router";
import { ClientsPage } from "@/components/pages/clients";

export const Route = createFileRoute("/_authed/clients/")({
  head: () => ({ meta: [{ title: "Clients · Leads Dashboard" }] }),
  component: ClientsPage,
});
