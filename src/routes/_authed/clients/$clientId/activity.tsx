import { createFileRoute } from "@tanstack/react-router";
import { ActivityPage } from "@/components/pages/client-activity";
import { activitySearch } from "@/lib/client-search";

export const Route = createFileRoute("/_authed/clients/$clientId/activity")({
  head: () => ({ meta: [{ title: "Activity · Leads Dashboard" }] }),
  validateSearch: activitySearch,
  component: ActivityPage,
});
