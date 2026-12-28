// What a page that failed to load shows: This page didn't load, with Try again and Go home. Inside
// the team's pages it first asks the server whether the person is still signed in: the tab keeps
// who is signed in while it stays there (src/lib/kept-reads.ts), so a session ended in another tab,
// or one that expired, is found only by a page's own read failing. That person is sent to sign in,
// and back to the page they asked for once they have, as the team's layout sends anyone signed out.
import { useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { whoAmI } from "@/functions/session";
import { reportLovableError } from "@/lib/lovable-error-reporting";

/** Where a failure was caught, so its report tells a team page's failure from the whole app's. */
type Boundary = "tanstack_root_error_component" | "tanstack_team_error_component";

export function FailedPage({
  error,
  reset,
  boundary = "tanstack_root_error_component",
}: ErrorComponentProps & { boundary?: Boundary }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary });
  }, [error, boundary]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button
            onClick={() => {
              const reloading = router.invalidate();
              reset();
              return reloading;
            }}
          >
            Try again
          </Button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

/**
 * A team page that failed: someone no longer signed in is sent to sign in, coming back to this
 * page after, and anyone else is shown the failure. Nothing is shown while the server is asked.
 */
export function FailedTeamPage(props: ErrorComponentProps) {
  const router = useRouter();
  const [stillSignedIn, setStillSignedIn] = useState(false);
  useEffect(() => {
    let shown = true;
    setStillSignedIn(false);
    const next = router.state.location.href;
    whoAmI().then(
      (who) => {
        if (!shown) return;
        if (who.signedIn) setStillSignedIn(true);
        else void router.navigate({ to: "/sign-in", search: { next }, replace: true });
      },
      // Not even that answered: the failure is the server's, and it's shown as one.
      () => shown && setStillSignedIn(true),
    );
    return () => {
      shown = false;
    };
  }, [props.error, router]);
  return stillSignedIn ? <FailedPage {...props} boundary="tanstack_team_error_component" /> : null;
}
