import { createFileRoute } from "@tanstack/react-router";

import { ClientsDirectory } from "../proto/pages";

export const Route = createFileRoute("/clients/")({
  head: () => ({ meta: [{ title: "Clients · Leads Dashboard" }] }),
  component: ClientsDirectory,
});
