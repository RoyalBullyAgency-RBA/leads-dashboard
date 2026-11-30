import { createFileRoute } from "@tanstack/react-router";
import { GlobalPage } from "@/components/pages/global";

export const Route = createFileRoute("/_authed/global")({
  head: () => ({ meta: [{ title: "Global · Leads Dashboard" }] }),
  component: GlobalPage,
});
