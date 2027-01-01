import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";

test("I inspect a transcript and play a saved call", async ({ page, shot }) => {
  const user = await newTeammate("Stefan", "member");
  const { url, secretKey } = local();
  const db = createClient<Database>(url, secretKey);
  const id = "01234567-1234-4567-8123-012345678901";
  await db.from("clients").insert({ id, name: "Bluebonnet HVAC" }).throwOnError();
  await db
    .from("callsling_companies")
    .insert({ company_id: "17", company_name: "Bluebonnet", client_id: id })
    .throwOnError();
  await db
    .from("callsling_numbers")
    .insert({
      company_id: "17",
      tracking_number_id: "42",
      phone_number: "2545559999",
      source: "Google Ads",
    })
    .throwOnError();
  const payload = {
    call_id: "71",
    tracking_number_id: "42",
    caller_phone_number: "2545557276",
    direction: "inbound",
    call_status: "answered",
    transcript: [
      { speaker: "staff", start: 0, end: 2, text: "How can we help?" },
      { speaker: "customer", start: 2, end: 8, text: "I need a quote for AC repair." },
    ],
  };
  await db
    .from("callsling_api_rows")
    .insert({
      kind: "call",
      feed: "history",
      callsling_id: "71",
      payload,
      body: JSON.stringify(payload),
      read_at: "2026-12-12T12:00:00Z",
    })
    .throwOnError();
  await db
    .from("callsling_recordings")
    .insert({
      call_id: "71",
      recording_url: "https://example.invalid/private",
      stored_at: "2026-12-13",
    })
    .throwOnError();
  const bucket = "callsling-recordings";
  await db.storage.createBucket(bucket, { public: false });
  const store = db.storage.from(bucket);
  const bytes = tone();
  expect((await store.upload("71", bytes, { contentType: "audio/wav" })).error).toBeNull();
  await page.setViewportSize({ width: 1440, height: 900 });
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ranges: string[] = [];
  await page.route("**/media/**", async (route) => {
    ranges.push(route.request().headers()["range"] ?? "");
    await held;
    await route.continue();
  });
  await page.goto("/clients/" + id + "/leads?end=2026-12-15&activity=Recordings");
  await signIn(page, user);
  await page.getByRole("link", { name: /7276/ }).click();
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(button("Play")).toBeVisible();
  await expect(button("Play")).toHaveAccessibleDescription("Transcript available below the player");
  await shot("recording");
  await button("Transcript").click();
  await expect(page.getByText("How can we help?")).toBeVisible();
  await expect(page.getByText("Evidence", { exact: true })).toBeVisible();
  await expect(page.locator('[data-speaker="Business"]')).toContainText("How can we help?");
  await expect(page.locator('[data-speaker="Contact"]')).toContainText("I need a quote");
  expect(ranges).toEqual([]);
  await button("Play").click();
  try {
    await expect.poll(() => ranges).toEqual(["bytes=0-"]);
    await expect(button("Pause")).toBeEnabled();
    await expect(page.getByRole("searchbox")).toBeEnabled();
  } finally {
    release();
  }
  const audio = page.locator("audio");
  await expect(audio).toHaveJSProperty("duration", 8);
  const track = audio.locator("track");
  await expect(track).toHaveAttribute("kind", "captions");
  await expect
    .poll(() =>
      track.evaluate((node: HTMLTrackElement) => {
        const cue = node.track.cues?.[0];
        return cue instanceof VTTCue ? [cue.startTime, cue.endTime, cue.text] : null;
      }),
    )
    .toEqual([0, 8, "staff: How can we help?\ncustomer: I need a quote for AC repair."]);
  await button("Pause").click();
  await expect(audio).toHaveJSProperty("paused", true);
  await button("Play from 0:02").click();
  await expect(page.locator('[data-speaker="Contact"]')).toHaveAttribute("aria-current", "true");
  await button("Pause").click();
  await shot("player");
  await page.getByRole("slider").press("End");
  await expect(audio).toHaveJSProperty("currentTime", 8);
  await button("1×").click();
  await expect(audio).toHaveJSProperty("playbackRate", 1.5);
  await button("Play").click();
  await expect(audio).toHaveJSProperty("paused", false);
  await button("Close history").click();
  await expect(audio).toHaveCount(0);
  const read = (workspace: string, call = "71") =>
    page.request.get(new URL("/media/" + workspace + "/" + call, page.url()).href, {
      headers: { Range: "bytes=4-11" },
    });
  const part = await read(id);
  expect(part.status()).toBe(206);
  expect(part.headers()["cache-control"]).toContain("no-store");
  expect(await part.body()).toEqual(bytes.subarray(4, 12));
  expect((await read(id, "72")).status()).toBe(404);
  expect((await read("01234567-1234-4567-8123-012345678902")).status()).toBe(404);
  await db
    .from("callsling_companies")
    .update({ client_id: null })
    .eq("company_id", "17")
    .throwOnError();
  expect((await read(id)).status()).toBe(404);
  await db
    .from("callsling_companies")
    .update({ client_id: id })
    .eq("company_id", "17")
    .throwOnError();
  expect((await read(id)).status()).toBe(206);
  const withoutText = { ...payload, transcript: [] };
  await db
    .from("callsling_api_rows")
    .update({ payload: withoutText, body: JSON.stringify(withoutText) })
    .eq("callsling_id", "71")
    .throwOnError();
  await page.reload();
  await page.getByRole("link", { name: /7276/ }).click();
  await expect(button("Play")).toHaveAccessibleDescription("Transcript unavailable");
  await expect(button("Transcript")).toHaveCount(0);
  await expect(track).toHaveAttribute("label", "Transcript unavailable");
  expect(await track.evaluate((node: HTMLTrackElement) => node.track.mode)).toBe("disabled");
  await db
    .from("callsling_recordings")
    .update({ gone_at: "2026-12-14" })
    .eq("call_id", "71")
    .throwOnError();
  expect((await read(id)).status()).toBe(404);
  await button("Play").click();
  await expect(page.getByText("Recording unavailable. Press Play to try again.")).toBeVisible();
  await db
    .from("callsling_recordings")
    .update({ gone_at: null, stored_at: null })
    .eq("call_id", "71")
    .throwOnError();
  expect((await read(id)).status()).toBe(404);
  await db
    .from("callsling_recordings")
    .update({ stored_at: "2026-12-13" })
    .eq("call_id", "71")
    .throwOnError();
  expect((await read(id)).status()).toBe(206);
  await db.from("teammates").delete().eq("user_id", user.id).throwOnError();
  expect((await read(id)).status()).toBe(404);
  await page.context().clearCookies();
  expect((await read(id)).status()).toBe(401);
});
function tone() {
  const b = Buffer.alloc(64044, 128);
  b.write("RIFF");
  b.writeUInt32LE(b.length - 8, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(8000, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write("data", 36);
  b.writeUInt32LE(64000, 40);
  for (let i = 44; i < b.length; i++) b[i] = 128 + 20 * Math.sin((i * Math.PI) / 10);
  return b;
}
