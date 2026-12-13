import { createFileRoute } from "@tanstack/react-router";

import { ClientLeads } from "../proto/leads";

export const Route = createFileRoute("/clients/$client/leads")({
  head: () => ({ meta: [{ title: "Leads · Leads Dashboard" }] }),
  component: ClientLeads,
});
