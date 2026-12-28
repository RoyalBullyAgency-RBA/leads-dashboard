import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { signedInAs } from "@/lib/layout-reads";
import { FailedTeamPage } from "@/ui/failed-page";
import { Frame, NotOnTeam } from "@/ui/frame";

// Every page of the app is inside this one. Nobody signed out gets past it to any of them, and an
// account that isn't on the team sees only that it isn't.
export const Route = createFileRoute("/_team")({
  // Asked again on entering the team's pages and after a save, not on each click between them.
  beforeLoad: async ({ location, context, cause }) => {
    const who = await signedInAs(context.kept, cause);
    if (!who.signedIn) redirect({ to: "/sign-in", search: { next: location.href }, throw: true });
    return { who };
  },
  component: Team,
  // A page that failed checks first whether its session ended, such as in another tab, while the
  // tab kept who is signed in: someone signed out is sent to sign in, not shown the failure.
  errorComponent: FailedTeamPage,
});

function Team() {
  const { who } = Route.useRouteContext();
  // Nobody signed out gets here: beforeLoad sent them to sign in.
  const me = who.signedIn ? who.me : null;
  if (!who.signedIn || !me) return <NotOnTeam />;
  return (
    <Frame me={me} sidebarShown={who.sidebarShown}>
      <Outlet />
    </Frame>
  );
}
