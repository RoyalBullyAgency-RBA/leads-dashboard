// What a click asked the server for, judged by counting, never by a clock: setup's rounds() and
// repeatedReads() (its scripts/release.mjs). The journeys' `clicks` fixture records each click
// (tests/e2e/fixtures.ts), so the answer is the same on a busy machine as on an idle one.

/** One server call a click made: its name, and when its request and answer came, in event order. */
export type Call = { name: string; start: number; end: number };

/** One click: the page it landed on, and the server calls it made, by name, in order. */
export type Click = { page: string; calls: string[] };

/**
 * How many rounds of server calls a click waited on: the longest chain of calls where each began
 * only after the one before it had answered. Counted from the order events came in, never a clock.
 */
export function rounds(calls: Call[]): number {
  const depth = calls.map(() => 1);
  calls.forEach((call, at) => {
    calls.slice(0, at).forEach((before, earlier) => {
      if (before.end <= call.start) depth[at] = Math.max(depth[at] ?? 1, (depth[earlier] ?? 1) + 1);
    });
  });
  return Math.max(0, ...depth);
}

/**
 * The reads two clicks in a row, to two different pages, both asked the server for: what a layout
 * above both read for each, as if the person had never been there.
 */
export function repeatedReads(clicks: Click[]): string[] {
  const problems: string[] = [];
  clicks.forEach((now, at) => {
    const before = clicks[at - 1];
    if (!before || before.page === now.page) return;
    const again = [...new Set(now.calls)].filter((call) => before.calls.includes(call));
    if (again.length > 0) {
      problems.push(
        `${before.page} and then ${now.page} both asked the server for ${again.join(", ")}: a layout's read is kept while the tab stays inside it`,
      );
    }
  });
  return problems;
}
