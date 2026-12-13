import { createFileRoute } from "@tanstack/react-router";

import { ClientOverview } from "../proto/client";

export const Route = createFileRoute("/clients/$client/")({
  head: () => ({ meta: [{ title: "Client · Leads Dashboard" }] }),
  component: ClientOverview,
});
