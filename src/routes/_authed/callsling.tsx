import { createFileRoute } from "@tanstack/react-router";
import { CallSlingPage } from "@/components/pages/callsling";

export const Route = createFileRoute("/_authed/callsling")({
  head: () => ({ meta: [{ title: "CallSling · Leads Dashboard" }] }),
  component: CallSlingPage,
});
