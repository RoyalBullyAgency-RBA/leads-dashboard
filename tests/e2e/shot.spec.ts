// shot() (fixtures.ts) isn't taken while an image the page draws is still on its way, or the proof
// shows a blank where a person's photo is: an image arrives after the text around it, so a journey
// that waits for the text can reach its screenshot first. This needs nothing of the app: it serves
// a page of its own at a path the app doesn't have, holds its image back, and shows the wait.
import type { Route } from "@playwright/test";

import { expect, test } from "./fixtures";

const PAGE = "/shot-fixture-page";

const html = `<!doctype html>
<html lang="en">
  <head><title>A page with a photo</title></head>
  <body>
    <main>
      <h1>A page with a photo</h1>
      <img src="${PAGE}/held.svg" alt="A photo held back" width="2" height="2" />
      <img src="${PAGE}/missing.svg" alt="A photo that never comes" width="2" height="2"
        onerror="this.hidden = true; document.getElementById('fallback').hidden = false" />
      <p id="fallback" hidden>No photo yet</p>
    </main>
  </body>
</html>`;

/** A 2 by 2 pixel picture, all one colour. */
const PICTURE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2" fill="#1d4ed8"/></svg>';

test("A screenshot waits for the page's images, and isn't taken while one is on its way", async ({
  page,
  shot,
}) => {
  const held: Route[] = [];
  await page.route(`**${PAGE}`, (route) => route.fulfill({ contentType: "text/html", body: html }));
  await page.route(`**${PAGE}/held.svg`, (route) => void held.push(route));
  await page.route(`**${PAGE}/missing.svg`, (route) => route.fulfill({ status: 404 }));

  await page.goto(PAGE, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "A page with a photo" })).toBeVisible();
  await expect.poll(() => held.length).toBe(1);

  // The photo is on its way: a screenshot now would show a blank where it goes.
  await expect(
    shot("photo-on-its-way"),
    "A screenshot was taken while an image was still on its way",
  ).rejects.toThrow(/A photo held back/);

  // Once it's there the screenshot is taken, though the broken photo behind its fallback never
  // comes: the page no longer draws it.
  await Promise.all(
    held.map((route) => route.fulfill({ contentType: "image/svg+xml", body: PICTURE })),
  );
  await expect(page.getByText("No photo yet")).toBeVisible();
  await shot("photo-arrived");
});
