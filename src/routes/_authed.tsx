// Every page under this layout needs a signed-in user; anyone else goes to the entry page.
// Row-level security enforces the same thing on the data itself.
import { Outlet, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { currentSession, useSession } from "@/lib/auth";

export const Route = createFileRoute("/_authed")({
  ssr: false,
  beforeLoad: async () => {
    const session = await currentSession();
    if (!session) throw redirect({ to: "/" });
    return { session };
  },
  component: AuthedLayout,
});

function AuthedLayout() {
  const navigate = useNavigate();
  const session = useSession(Route.useRouteContext().session);
  useEffect(() => {
    if (!session) void navigate({ to: "/" });
  }, [session, navigate]);
  return session ? <Outlet /> : null;
}
