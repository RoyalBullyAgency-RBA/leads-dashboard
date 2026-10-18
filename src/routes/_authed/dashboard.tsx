// The old messages address (#23). Its campaign sidebar and "All messages" made way for the Client
// switcher (#26, #28), so a link to it lands on the agency view's Clients list.
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authed/dashboard")({
  beforeLoad: () => {
    throw redirect({ to: "/clients", replace: true });
  },
});
