// What the app's layouts read for their pages: who is signed in, for every page of the team's. It
// goes through its kept read (kept-reads.ts), so a click between the team's pages doesn't ask the
// server again: only entering the team's pages, a save, the tab coming back into sight or a page
// that failed does. The journey that counts each click's server calls
// (tests/e2e/navigation.spec.ts) fails if it's asked on every click again.
import { whoAmI, type Who } from "@/functions/session";

import type { Cause, Kept } from "./kept-reads";

/** The reads the layouts keep, one set per router (src/router.tsx). */
export type LayoutReads = { who: Kept<Who> };

/** Who is signed in, as the team's layout needs it before any of its pages. */
export const signedInAs = (kept: LayoutReads, cause: Cause): Promise<Who> =>
  kept.who.read("", cause, () => whoAmI());
