import { createFileRoute } from "@tanstack/react-router";

import { Unlinked } from "../proto/pages";

export const Route = createFileRoute("/unlinked")({
  head: () => ({ meta: [{ title: "Unlinked · Leads Dashboard" }] }),
  component: Unlinked,
});
