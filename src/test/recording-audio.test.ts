// @vitest-environment node
import { expect, it, vi } from "vitest";
import { recordingAudio } from "@/lib/callsling";

const reached = vi.hoisted(() => [] as { url: URL; cache: RequestCache | undefined }[]);

vi.mock("@/integrations/supabase/client", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return {
    supabase: createClient("https://local-review.invalid", "local-test-key", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
          reached.push({ url: new URL(String(input)), cache: init?.cache });
          return new Response(new Uint8Array([1, 2, 3]), {
            status: 200,
            headers: { "content-type": "audio/mpeg" },
          });
        },
      },
    }),
  };
});

it("reads the recording uncached and under a new address, every Play", async () => {
  await recordingAudio("501");
  const audio = await recordingAudio("501");

  expect(audio.size).toBe(3);
  expect(reached).toHaveLength(2);
  for (const { url, cache } of reached) {
    expect(url.origin + url.pathname).toBe(
      "https://local-review.invalid/storage/v1/object/callsling-recordings/501",
    );
    expect([...url.searchParams.keys()]).toEqual(["cacheNonce"]);
    expect(cache).toBe("no-store");
  }
  const [first, second] = reached.map(({ url }) => url.href);
  expect(first).not.toBe(second);
});
