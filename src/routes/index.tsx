import { createFileRoute } from "@tanstack/react-router";

import { AgencyOverview } from "../proto/overview";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Overview · Leads Dashboard" }] }),
  component: AgencyOverview,
});
