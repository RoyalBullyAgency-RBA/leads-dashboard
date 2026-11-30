import { createFileRoute, redirect } from "@tanstack/react-router";
import { AuthedLayout } from "@/components/pages/authed-layout";
import { currentSession } from "@/lib/auth";
import { staffCheck } from "@/lib/staff";

export const Route = createFileRoute("/_authed")({
  ssr: false,
  beforeLoad: async () => {
    const session = await currentSession();
    if (!session) {
      redirect({ to: "/", throw: true });
      // redirect's type doesn't say `throw: true` makes it throw.
      throw new Error("The redirect to sign-in didn't throw.");
    }
    return { session, staff: await staffCheck(session.user.id) };
  },
  component: AuthedLayout,
});
