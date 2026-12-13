import { createFileRoute } from "@tanstack/react-router";

import { ClientActivity } from "../proto/pages";

export const Route = createFileRoute("/clients/$client/activity")({
  head: () => ({ meta: [{ title: "Activity · Leads Dashboard" }] }),
  component: ClientActivity,
});
