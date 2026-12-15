// What every journey is built from. A journey takes a screenshot with `shot("name")` at each step
// a person would look at, after waiting for what that step shows. Each screenshot, and the page
// every journey ends on, is checked with axe for WCAG 2.2 A and AA, so no journey has to remember
// to. The check fails a journey that passes without a screenshot, and a screen no journey took one
// on: tests/proof/proof.ts. Every outside service's fake (tests/fakes/index.ts) is served here, in
// the journeys' own process, at the address the app was started with: a journey changes a fake's
// state by calling the fake's own functions. Each journey starts from the database and the mailbox
// as the run started them, so the same commit takes the same screenshots on every run. `clicks`
// records what a click asked the server for, counted, never timed.
import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type Locator, type Page } from "@playwright/test";

import { startOver } from "../../scripts/stack.ts";
import { FAKES } from "../fakes/index.ts";
import type { Shot } from "../proof/proof.ts";
import { rounds, type Call, type Click } from "../support/clicks.ts";
import { serveAll } from "../support/fakes.ts";
import { emptyMailbox } from "../support/mailbox.ts";

/** A screenshot of the journey's page, or of another page it opened, such as a second person's. */
type Shoot = (name: string, of?: Page) => Promise<void>;

/**
 * Every fade and slide on the page that ends has ended, so what's shown is what a person sees.
 * Journeys run with reduced motion (playwright.config.ts), which the app honors by ending each one
 * at once, so none can start between this wait and the read after it: a toast that times out is
 * there or it's gone. This wait is for what a library animates from a script regardless.
 */
const settled = (page: Page) =>
  page.evaluate(async () => {
    const ending = document
      .getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity);
    await Promise.allSettled(ending.map((animation) => animation.finished));
  });

/**
 * The page's images a screenshot would show blank, by their alt text or, without one, their
 * address: those still on their way, and those that came and can't be shown. Empty once each has
 * arrived and is decoded, so it is painted. A page shows an image after the rest of it, and on its
 * own schedule: a Profile signs a new link for each photo every time it's read, so after a save
 * every photo on it is fetched again, after the text the journey waited for has changed. Every
 * image the page draws counts, in view or not, as the page can still scroll before the screenshot;
 * one it doesn't draw, such as a broken image hidden once its fallback showed, doesn't. The browser
 * never fetches a lazy image out of view, so each is made eager first, which starts its request.
 * Which images are drawn is read again on every call, as the page goes on changing between them.
 */
const unshown = (page: Page) =>
  page.evaluate(async () => {
    for (const image of document.images) if (image.loading === "lazy") image.loading = "eager";
    const images = [...document.images].filter((image) =>
      image.checkVisibility({ visibilityProperty: true, opacityProperty: false }),
    );
    const name = (image: HTMLImageElement) => image.alt || image.currentSrc || image.src;
    const coming = images.filter((image) => !image.complete);
    const arrived = images.filter((image) => image.complete);
    const decoded = await Promise.allSettled(arrived.map((image) => image.decode()));
    const failed = arrived.filter((_, at) => decoded[at]?.status === "rejected");
    return [
      ...(coming.length > 0 ? [`On their way: ${coming.map(name).join(", ")}`] : []),
      ...(failed.length > 0 ? [`Didn't load: ${failed.map(name).join(", ")}`] : []),
    ].join(". ");
  });

/**
 * Runs in every page a journey opens, before the app: notes whether the mouse was last moved, as
 * hover() does, or pressed, as a click does. Playwright leaves the mouse where it clicked, and the
 * browser draws hovered whatever is under it, the button pressed or what the page moves there
 * later, which it does when it gets to it, with no pointermove: in some runs before a screenshot
 * and in others after. So a screenshot moves the mouse off the page unless the journey hovered.
 * The note is the page's journeyHovers, read by shot().
 */
function marksHovers() {
  addEventListener("pointermove", () => Reflect.set(window, "journeyHovers", true), true);
  addEventListener("pointerdown", () => Reflect.set(window, "journeyHovers", false), true);
}

/**
 * Runs in every page a journey opens, before the app: no text cursor is drawn, from the start, so
 * none blinks into a screenshot. Playwright's own way, its default for every screenshot, is to
 * write the hiding into each input's style just before the shot and take it out after, and the
 * browser draws those inputs and what is near them again for it, their edges a few levels apart
 * from one time to the next. A style sheet the page adopts is outside its document, so the app's
 * first render matches the server's.
 */
function hidesCaret() {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync("*, *::before, *::after { caret-color: transparent !important; }");
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}

/** What a keyboard or a screen reader can't use on the page as it is now: WCAG 2.2, A and AA. */
async function unusable(page: Page): Promise<string[]> {
  await settled(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return violations.flatMap((violation) =>
    violation.nodes.map(
      (node) => `${violation.id}: ${violation.help}. ${node.failureSummary ?? ""}\n  ${node.html}`,
    ),
  );
}

/** What one click asked the server for, in order, and how it waited. */
type Clicked = Click & {
  /** Rounds of server calls the click waited on, one after another (tests/support/clicks.ts). */
  rounds: number;
  /** Whole pages loaded: an in-app click loads none. */
  documents: number;
};

/** Records a click: what it asked the server for until `shows` is there and every answer is in. */
type Clicks = { click: (link: Locator, shows: Locator) => Promise<Clicked> };

/** A server function's request: TanStack Start sends each to /_serverFn/<its id>. */
const SERVER_FUNCTION = /\/_serverFn\/([^/?]+)/;

export const test = base.extend<
  { world: undefined; shot: Shoot; usable: undefined; clicks: Clicks },
  { fakes: undefined }
>({
  // Every browser a journey opens, its own page's and a second person's alike, notes whether the
  // mouse was moved on purpose, and draws no text cursor.
  browser: [
    async ({ browser }, provide) => {
      const opened = browser.newContext.bind(browser);
      browser.newContext = async (options) => {
        const context = await opened(options);
        await context.addInitScript(marksHovers);
        await context.addInitScript(hidesCaret);
        return context;
      };
      await provide(browser);
    },
    { scope: "worker" },
  ],
  // On for every journey, before it makes anything: the rows and the mail the run started with,
  // and nothing a test before it left. What a screen lists is then what this journey made, so it
  // names its things plainly, and the lists' order and counts are the same on every run.
  world: [
    async ({}, provide) => {
      startOver(process.env["LOCAL_SUPABASE_STACK"]);
      await emptyMailbox();
      await provide(undefined);
    },
    { auto: true },
  ],
  // On for every journey: each outside service's fake is up where the app was sent.
  fakes: [
    async ({}, provide) => {
      const close = await serveAll(FAKES);
      await provide(undefined);
      await close();
    },
    { scope: "worker", auto: true },
  ],
  shot: async ({ page }, provide, info) => {
    const taken: Shot[] = [];
    await provide(async (name, of = page) => {
      const file = info.outputPath(`${String(taken.length + 1).padStart(2, "0")}-${name}.png`);
      // Nothing is drawn hovered only because a click left the mouse on it (marksHovers).
      const hovers = await of.evaluate(() => Reflect.get(window, "journeyHovers") === true);
      if (!hovers) await of.mouse.move(-1, -1);
      // A screenshot is of a page that has finished changing: every image on it is there.
      await expect.poll(() => unshown(of), `Images shown blank at "${name}"`).toBe("");
      await settled(of);
      // The run's own address, as in an invite link, is on a free port that differs on every run,
      // so it's covered, with what follows it in the same text, such as the link's secret token.
      const mask = [of.getByText(new URL(of.url()).host)];
      // The cursor is hidden already (hidesCaret), so the shot changes nothing on the page. The
      // first paint after a layout change can still differ even once the page reports its
      // animations finished, so the shot kept is the second of two identical frames in a row.
      let previous = await of.screenshot({ mask, caret: "initial" });
      await expect
        .poll(
          async () => {
            const frame = await of.screenshot({ path: file, mask, caret: "initial" });
            const stable = previous.equals(frame);
            previous = frame;
            return stable;
          },
          { message: `No stable screenshot at "${name}"` },
        )
        .toBe(true);
      taken.push({ name, file, screen: new URL(of.url()).pathname });
      expect(await unusable(of), `Not usable by everyone at "${name}"`).toEqual([]);
    });
    // The proof reporter reads this list: tests/proof/reporter.ts.
    await info.attach("proof", { body: JSON.stringify(taken), contentType: "application/json" });
  },
  clicks: async ({ page }, provide) => {
    const calls: Call[] = [];
    const documents: number[] = [];
    const open = new Map<object, number>();
    // The order events came in: what rounds() reads instead of a clock.
    const order = { next: 0 };
    page.on("request", (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
        documents.push((order.next += 1));
      }
      const id = SERVER_FUNCTION.exec(request.url())?.[1];
      if (!id) return;
      open.set(request, calls.length);
      calls.push({ name: id, start: (order.next += 1), end: Infinity });
    });
    // A call has ended for the app once its answer starts to arrive: a streamed answer can let the
    // app make its next call before the last of it, and counting from there would show two calls
    // made one after the other as made at once.
    const answered = (request: object) => {
      const at = open.get(request);
      const call = at === undefined ? undefined : calls[at];
      if (call && call.end === Infinity) call.end = order.next += 1;
    };
    page.on("response", (response) => answered(response.request()));
    page.on("requestfailed", answered);
    await provide({
      click: async (link, shows) => {
        const from = calls.length;
        const since = (order.next += 1);
        await link.click();
        await expect(shows).toBeVisible();
        await expect
          .poll(() => calls.slice(from).every((call) => call.end !== Infinity))
          .toBe(true);
        const made = calls.slice(from);
        return {
          page: new URL(page.url()).pathname,
          calls: made.map((call) => call.name),
          rounds: rounds(made),
          documents: documents.filter((at) => at > since).length,
        };
      },
    });
  },
  // On for every journey: the page it ends on is one everyone can use.
  usable: [
    async ({ page }, provide, info) => {
      await provide(undefined);
      if (info.status !== "passed") return;
      expect(await unusable(page), "Not usable by everyone where the journey ended").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
