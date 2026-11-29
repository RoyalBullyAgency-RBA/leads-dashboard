import { createFileRoute } from "@tanstack/react-router";
import { ConfigPage } from "@/components/pages/client-config";

export const Route = createFileRoute("/_authed/clients/$clientId/config")({
  head: () => ({ meta: [{ title: "Client config · Leads Dashboard" }] }),
  component: ConfigPage,
});
