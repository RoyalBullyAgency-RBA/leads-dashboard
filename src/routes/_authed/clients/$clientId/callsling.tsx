import { createFileRoute } from "@tanstack/react-router";
import { ClientCallSlingPage } from "@/components/pages/client-callsling";

export const Route = createFileRoute("/_authed/clients/$clientId/callsling")({
  head: () => ({ meta: [{ title: "CallSling · Leads Dashboard" }] }),
  component: ClientCallSlingPage,
});
