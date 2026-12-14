// What a page the server rendered already holds of its layouts' reads. A page opened by its
// address, or reloaded, was rendered by the server, and the browser takes its layout's answer (who
// is signed in) from there without running its beforeLoad again. So the kept reads (kept-reads.ts)
// start empty, and the first click would ask the server for it before its page's own reads. This
// keeps what the page shows at the first read, as if the tab had read it on entering.
import type { MakeRouteMatchUnion } from "@tanstack/react-router";

import type { Cause, Kept, KeptReads } from "./kept-reads";
import type { LayoutReads } from "./layout-reads";

/** Runs `first` ahead of every read `kept` makes. */
function ahead<Answer>(kept: Kept<Answer>, first: () => void): void {
  const read = kept.read.bind(kept);
  kept.read = (key: string, cause: Cause, answer: () => Promise<Answer>) => {
    first();
    return read(key, cause, answer);
  };
}

/** Keeps who is signed in from the page shown. */
export function keepShown(kept: LayoutReads, shown: readonly MakeRouteMatchUnion[]): void {
  // A page that failed keeps nothing: its next click reads again, as any failed page's does.
  if (shown.some((match) => match.status !== "success")) return;
  for (const match of shown) {
    if (match.routeId === "/_team") {
      const who = match.context.who;
      void kept.who.read("", "enter", () => Promise.resolve(who));
    }
  }
}

/**
 * Runs `keep` ahead of the first read the layouts' reads make. Once only, and not at all if the
 * reads were forgotten before it (a save, the tab coming back into sight, a page that failed),
 * since what the page shows may then be out of date too.
 */
export function keepsFirst(reads: KeptReads, kept: LayoutReads, keep: () => void): void {
  let waiting = true;
  const forget = reads.forget.bind(reads);
  reads.forget = () => {
    waiting = false;
    forget();
  };
  const first = () => {
    if (!waiting) return;
    waiting = false;
    keep();
  };
  ahead(kept.who, first);
}
