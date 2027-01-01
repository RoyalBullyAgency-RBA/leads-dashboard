import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";

import type { Who } from "./functions/session";
import { forgetsWhenStale, KeptReads } from "./lib/kept-reads";
import type { LayoutReads } from "./lib/layout-reads";
import { keepsFirst, keepShown } from "./lib/shown-reads";
import { routeTree } from "./routeTree.gen";

/** The reads the app's layouts keep (src/lib/kept-reads.ts), one set per router. */
export function keptReads(): { reads: KeptReads; kept: LayoutReads } {
  const reads = new KeptReads();
  return { reads, kept: { who: reads.kept<Who>() } };
}

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = new QueryClient();
  // What the layouts read for their pages, kept while the tab stays inside them (src/lib/kept-reads.ts).
  const { reads, kept } = keptReads();

  const router = createRouter({
    routeTree,
    context: { queryClient, kept },
    scrollRestoration: true,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
    // A page read again waits for its loaders, so `await router.invalidate()` ends once the page
    // shows what was saved. The router's default reads a loader again in the background and ends
    // the await before its answer: a save then said so while the page still showed what was there
    // before, for as long as the read took.
    defaultStaleReloadMode: "blocking",
  });

  forgetsWhenStale(router, reads);
  const clearWorkspace = () => {
    router.clearCache();
    queryClient.removeQueries({ queryKey: ["history"], type: "inactive" });
  };
  globalThis.document?.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") clearWorkspace();
  });
  router.subscribe("onResolved", () => {
    if (
      !router.state.matches.some((m) => m.routeId === "/_team") ||
      router.state.matches.some((m) => m.status === "error")
    )
      clearWorkspace();
  });
  // A page the server rendered holds its layouts' answers already: the first click keeps them
  // rather than asking for them again (src/lib/shown-reads.ts).
  keepsFirst(reads, kept, () => keepShown(kept, router.state.matches));
  return router;
};
