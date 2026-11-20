// #71: a call's recording plays in the Lead from the app's own copy, with a seek bar. Until the copy
// is kept, the Lead keeps CallSling's link and says why. Screenshots go to
// .scratch/leads-dashboard/screens/71/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import {
  CLIENT_IDS,
  E2E_NOW,
  FLYING_COW_CALLSLING,
  fakeCall,
  fakeDelivery,
  keptRecording,
  signedInWith,
  type FakeRecording,
} from "./fake-backend";
import { leadPanel as lead, screenshots } from "./helpers";

const shot = screenshots(71);

// A made-up Flying Cow call, answered with a recording, `hoursAgo` before the tests' now.
function answered(id: number, caller: string, hoursAgo: number) {
  const payload = fakeCall(id, ...FLYING_COW_CALLSLING, {
    caller_phone_number: caller,
    call_duration: 125,
    recording_url: `https://callsling.com/recording-${id}`,
  });
  const at = Math.round(E2E_NOW.getTime() / 1000 - hoursAgo * 3600);
  return fakeDelivery(`d${id}`, { ...payload, timestamp: at }, "2026-10-20T00:00:00Z");
}

const KEPT = "+15550100501";
const FAILED = "+15550100502";
const WAITING = "+15550100503";
const NOT_QUEUED = "+15550100504";
const GONE = "+15550100505";

const recordings: FakeRecording[] = [
  keptRecording("501"),
  {
    call_id: "502",
    stored_at: null,
    last_error: "CallSling's audio file answered HTTP 404.",
    attempts: 3,
    last_tried_at: "2026-10-22T19:00:00Z",
  },
  { call_id: "503", stored_at: null, last_error: null, attempts: 0, last_tried_at: null },
  {
    call_id: "505",
    stored_at: null,
    last_error: "CallSling's audio file answered HTTP 404.",
    attempts: 7,
    last_tried_at: "2026-10-22T19:00:00Z",
    gone_at: "2026-10-23T12:00:00Z",
  },
];

async function openLead(page: Page, caller: string) {
  return (await openLeadWith(page, caller)).panel;
}

async function openLeadWith(page: Page, caller: string) {
  const backend = await signedInWith(
    page,
    [
      answered(501, KEPT, 4),
      answered(502, FAILED, 3),
      answered(503, WAITING, 2),
      answered(504, NOT_QUEUED, 1),
      answered(505, GONE, 5),
    ],
    { callsling_recordings: recordings },
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}?lead=${encodeURIComponent(caller)}`);
  await expect(lead(page).getByRole("heading", { level: 2 })).toBeVisible();
  return { panel: lead(page), backend };
}

// Every request the page makes to the project's Storage, from now on.
function storageRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/storage/v1/")) seen.push(`${request.method()} ${url.pathname}`);
  });
  return seen;
}

test("a kept recording plays in the Lead from the app's copy, with a seek bar", async ({
  page,
}) => {
  const storage = storageRequests(page);
  const panel = await openLead(page, KEPT);

  // Nothing is read until Play is pressed (#241, review 1 F2).
  const play = panel.getByRole("button", { name: "Play recording" });
  await expect(play).toBeVisible();
  await expect(panel.getByLabel("Recording of the call")).toHaveCount(0);
  expect(storage).toEqual([]);
  await play.click();

  const player = panel.getByLabel("Recording of the call");
  await expect(player).toBeVisible();
  await expect(player).toHaveAttribute("controls", "");
  // Played from the page's memory, read once as the signed-in user: no signed address that would
  // outlive a removal from the staff list is ever asked for or handed to the player.
  await expect(player).toHaveAttribute("src", /^blob:/);
  expect(storage).toEqual(["GET /storage/v1/object/callsling-recordings/501"]);
  // The browser reads the copy: one second of audio, which the seek bar spans.
  await expect
    .poll(() => player.evaluate((audio: HTMLAudioElement) => Math.round(audio.duration)))
    .toBe(1);
  await expect(panel.getByRole("link", { name: /Open recording in CallSling/ })).toHaveCount(0);
  await shot(page, "1-kept", panel);
});

// #241 review 1 F2: someone removed from the staff list with the Lead open gets nothing on Play.
test("a kept recording isn't played to someone removed from the staff list", async ({ page }) => {
  const { panel, backend } = await openLeadWith(page, KEPT);
  backend.tables.staff.length = 0;

  await panel.getByRole("button", { name: "Play recording" }).click();

  await expect(panel).toContainText("The app's copy couldn't be loaded: Object not found");
  await expect(panel.getByLabel("Recording of the call")).toHaveCount(0);
  await expect(panel.getByRole("link", { name: /Open recording in CallSling/ })).toBeVisible();
});

test("a recording not kept yet keeps CallSling's link and says why", async ({ page }) => {
  let panel = await openLead(page, FAILED);
  await expect(panel.getByLabel("Recording of the call")).toHaveCount(0);
  await expect(panel.getByRole("link", { name: /Open recording in CallSling/ })).toHaveAttribute(
    "href",
    "https://callsling.com/recording-502",
  );
  await expect(panel).toContainText(
    "Not copied into the app yet: CallSling's audio file answered HTTP 404. Tried 3 times; the app tries again later.",
  );
  await shot(page, "2-failed", panel);

  panel = await openLead(page, WAITING);
  await expect(panel).toContainText("Being copied into the app.");

  // A call the API hasn't named yet (only its webhook delivery is in): the link alone.
  panel = await openLead(page, NOT_QUEUED);
  await expect(panel.getByRole("link", { name: /Open recording in CallSling/ })).toBeVisible();
  await expect(panel).not.toContainText("copied into the app");
});

// #99: a recording CallSling no longer has isn't tried again, and the Lead says so.
test("a recording CallSling no longer has says so, beside CallSling's link", async ({ page }) => {
  const panel = await openLead(page, GONE);

  await expect(panel).toContainText("CallSling no longer has this recording.");
  await expect(panel).not.toContainText("tries again later");
  await expect(panel.getByRole("link", { name: /Open recording in CallSling/ })).toHaveAttribute(
    "href",
    "https://callsling.com/recording-505",
  );
  await screenshots(99)(page, "1-gone", panel);
});
