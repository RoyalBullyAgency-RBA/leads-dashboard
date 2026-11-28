// Old links still land here.
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authed/dashboard")({
  beforeLoad: () => {
    throw redirect({ to: "/clients", replace: true });
  },
});
