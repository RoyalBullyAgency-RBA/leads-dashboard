// @vitest-environment node
// A kept recording is read on every Play past the browser's cache, so Storage's staff check runs
// each time, even for audio played before the person was removed (review 3 F8 of #241). Run
// through the real Supabase Storage client against a local stand-in; no request leaves this
// process.
import { expect, it, vi } from "vitest";
import { recordingAudio } from "@/lib/callsling";

const asked = vi.hoisted(() => [] as { url: string; cache: RequestCache | undefined }[]);

vi.mock("@/integrations/supabase/client", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return {
    supabase: createClient("https://local-review.invalid", "local-test-key", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
          asked.push({ url: String(input), cache: init?.cache });
          return new Response(new Uint8Array([1, 2, 3]), {
            status: 200,
            headers: { "content-type": "audio/mpeg" },
          });
        },
      },
    }),
  };
});

it("reads the recording uncached, every Play", async () => {
  await recordingAudio("501");
  const audio = await recordingAudio("501");

  expect(audio.size).toBe(3);
  expect(asked).toEqual([
    {
      url: "https://local-review.invalid/storage/v1/object/callsling-recordings/501",
      cache: "no-store",
    },
    {
      url: "https://local-review.invalid/storage/v1/object/callsling-recordings/501",
      cache: "no-store",
    },
  ]);
});
