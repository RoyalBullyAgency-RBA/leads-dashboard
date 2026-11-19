// #233: a call's transcripts show in the Lead's "From the calls" slot, each labelled with its call
// and its source (a named file, or a model), one per source. Screenshots go to
// .scratch/leads-dashboard/screens/233/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import {
  CLIENT_IDS,
  E2E_NOW,
  FLYING_COW_CALLSLING,
  fakeCall,
  fakeDelivery,
  signedInWith,
  type FakeTranscript,
} from "./fake-backend";
import { leadPanel as lead, screenshots } from "./helpers";

const shot = screenshots(233);

// A made-up Flying Cow call from `caller`, answered, `hoursAgo` before the tests' now.
function answered(id: number, caller: string, hoursAgo: number) {
  const payload = fakeCall(id, ...FLYING_COW_CALLSLING, {
    caller_phone_number: caller,
    call_duration: 125,
  });
  const at = Math.round(E2E_NOW.getTime() / 1000 - hoursAgo * 3600);
  return fakeDelivery(`d${id}`, { ...payload, timestamp: at }, "2026-10-20T00:00:00Z");
}

const HEARD = "+15550102331";
const UNHEARD = "+15550102332";

// Call 2331 has two transcripts, one from a file and one from a model; 2332 and 2333 have none.
const transcripts: FakeTranscript[] = [
  {
    call_id: "2331",
    source: "Callsling Jobs August 2025.xlsx",
    source_kind: "file",
    source_version: null,
    text: "Hi, my AC stopped blowing cold. Can someone come out to 12 Example Lane tomorrow?",
    transcribed_at: null,
    stored_at: "2026-11-19T18:00:00Z",
  },
  {
    call_id: "2331",
    source: "Qwen/Qwen3-ASR-1.7B-hf",
    source_kind: "model",
    source_version: "abc1234",
    text: "Hi my AC stopped blowing cold can someone come out to twelve Example Lane tomorrow",
    transcribed_at: "2026-11-19T17:30:00Z",
    stored_at: "2026-11-19T18:05:00Z",
  },
];

async function openLead(page: Page, caller: string) {
  await signedInWith(
    page,
    [answered(2331, HEARD, 3), answered(2332, HEARD, 2), answered(2333, UNHEARD, 1)],
    { call_transcripts: transcripts },
  );
  await page.setViewportSize({ width: 1440, height: 1400 });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}?lead=${encodeURIComponent(caller)}`);
  await expect(lead(page).getByRole("heading", { level: 2 })).toBeVisible();
  return lead(page);
}

test("a call's transcripts show in From the calls, each with its call and source", async ({
  page,
}) => {
  const panel = await openLead(page, HEARD);
  await shot(page, "lead-with-transcripts", panel.getByText(/^From the calls/).first());

  const slot = panel.getByRole("region", { name: "From the calls" });
  await expect(slot).toContainText("Call on Oct 20, 9:00 AM");
  const kept = slot.getByRole("article");
  await expect(kept).toHaveCount(2);
  await expect(kept.nth(0)).toContainText("From the file Callsling Jobs August 2025.xlsx");
  await expect(kept.nth(0)).toContainText("Hi, my AC stopped blowing cold.");
  await expect(kept.nth(1)).toContainText(
    "From the model Qwen/Qwen3-ASR-1.7B-hf (abc1234), transcribed Nov 19",
  );
  await expect(kept.nth(1)).toContainText("twelve Example Lane");
  // The call with no transcript isn't listed in the slot.
  await expect(slot).not.toContainText("Oct 20, 10:00 AM");
});

test("a Lead whose calls have no transcript says so", async ({ page }) => {
  const panel = await openLead(page, UNHEARD);
  await shot(page, "lead-without-transcripts", panel.getByText(/^From the calls/).first());
  await expect(panel).toContainText("From the calls: no transcript yet");
  await expect(panel.getByRole("region", { name: "From the calls" })).toHaveCount(0);
});
