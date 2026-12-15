// What a layout read for its pages, kept while the tab stays inside it. A layout's beforeLoad runs on
// every navigation, even to a sibling page, so a layout that asked the server who is signed in asked
// again on every click, before the page could ask for its own: Team waited on that read and then
// its own, one after the other. Its loader isn't read again while the tab stays (the router's own
// rule), and this gives a beforeLoad the same rule.
//
// Nothing here decides who may see what: every server function still finds who is signed in from
// the request, and row level security still applies to them. This only spares the page asking again
// for what it was already told.
import type { AnyRouter } from "@tanstack/react-router";

/** Why the router is running a beforeLoad: what the router itself passes as `cause`. */
export type Cause = "enter" | "stay" | "preload";

/** One read a layout makes, each answer kept under a key, such as the id of what the layout is of. */
export class Kept<Answer> {
  readonly #answers = new Map<string, Promise<Answer>>();

  /**
   * `read`'s answer, read again whenever the tab enters the layout: on the first page shown, from
   * outside it, such as after signing in, or for another key. While it stays, the answer kept on
   * entering is used. A preload, made before the person has gone anywhere, uses a kept answer if
   * there is one and keeps nothing of its own. A read that fails isn't kept.
   */
  read(key: string, cause: Cause, read: () => Promise<Answer>): Promise<Answer> {
    const kept = this.#answers.get(key);
    if (cause !== "enter" && kept) return kept;
    const reading = read();
    if (cause === "preload") return reading;
    this.#answers.set(key, reading);
    reading.catch(() => {
      if (this.#answers.get(key) === reading) this.#answers.delete(key);
    });
    return reading;
  }

  /** Forgets every answer, so the next navigation reads each again. */
  forget(): void {
    this.#answers.clear();
  }
}

/** Every read the app's layouts keep, one set per router: per tab, and per request on the server. */
export class KeptReads {
  readonly #all: Kept<unknown>[] = [];

  /** A read of its own, which forget() forgets with the rest. */
  kept<Answer>(): Kept<Answer> {
    const kept = new Kept<Answer>();
    this.#all.push(kept);
    return kept;
  }

  forget(): void {
    for (const kept of this.#all) kept.forget();
  }
}

/** What tells the reads the person may have been away: the page's document, in a browser. */
export type Seen = Pick<Document, "visibilityState" | "addEventListener">;

/**
 * Forgets the kept reads whenever what they said may have changed, so the next navigation asks
 * the server again, as every click did before they were kept:
 *
 * - `router.invalidate()`, which every save calls to show what it saved, forgets them first, so the
 *   page read again reads its layouts again too.
 * - The tab coming back into sight: while it was away, the person may have signed out in another
 *   tab, or a teammate changed their role.
 * - A page that failed to load: its session may have ended, and the next click should find that
 *   out and send the person to sign in, not show the same failure again.
 */
export function forgetsWhenStale(
  router: AnyRouter,
  reads: KeptReads,
  seen: Seen | undefined = globalThis.document,
): void {
  const invalidate = router.invalidate;
  router.invalidate = (options) => {
    reads.forget();
    return invalidate(options);
  };
  seen?.addEventListener("visibilitychange", () => {
    if (seen.visibilityState === "visible") reads.forget();
  });
  router.subscribe("onResolved", () => {
    if (router.state.matches.some((match) => match.status === "error")) reads.forget();
  });
}
