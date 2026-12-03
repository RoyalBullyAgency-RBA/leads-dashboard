import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CallRecording } from "@/components/call-recording";
import type { StoredRecording } from "@/lib/callsling";
import type { Message } from "@/lib/messages";

const kept = (callId: string): StoredRecording => ({
  call_id: callId,
  stored_at: "2026-10-22T20:05:00Z",
  last_error: null,
  attempts: 1,
  last_tried_at: "2026-10-22T20:05:00Z",
  gone_at: null,
});

const recordings = new Map([
  ["501", kept("501")],
  ["502", kept("502")],
]);

vi.mock("@/hooks/use-routing", async (importActual) => ({
  ...(await importActual<typeof import("@/hooks/use-routing")>()),
  useRecordings: () => ({ data: recordings }),
}));

const audioFor = vi.hoisted(() => vi.fn((id: string) => Promise.resolve(new Blob([id]))));
vi.mock("@/lib/callsling", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/callsling")>()),
  recordingAudio: audioFor,
}));

function call(id: string): Message {
  return {
    key: `call:${id}`,
    channel: "call",
    direction: null,
    callerNumber: "+15550100501",
    trackingNumber: null,
    trackingNumberId: null,
    at: new Date("2026-10-22T20:00:00Z"),
    status: null,
    durationSec: 125,
    recordingUrl: `https://callsling.com/recording-${id}`,
    body: null,
    company: null,
    campaign: null,
    shown: { recordId: id, feed: "webhook", at: new Date("2026-10-22T20:00:00Z"), fields: [] },
    others: [],
  };
}

let made: string[] = [];
let revoked: string[] = [];
const live = () => made.filter((url) => !revoked.includes(url));

beforeEach(() => {
  made = [];
  revoked = [];
  audioFor.mockClear();
  URL.createObjectURL = (blob: Blob | MediaSource) => {
    const url = `blob:test/${String(made.length)}-${blob instanceof Blob ? String(blob.size) : ""}`;
    made.push(url);
    return url;
  };
  URL.revokeObjectURL = (url: string) => {
    revoked.push(url);
  };
});

afterEach(() => {
  Reflect.deleteProperty(URL, "createObjectURL");
  Reflect.deleteProperty(URL, "revokeObjectURL");
});

let client = new QueryClient();
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
});

function wrap(node: ReactNode) {
  return (
    <StrictMode>
      <QueryClientProvider client={client}>{node}</QueryClientProvider>
    </StrictMode>
  );
}

const player = () => screen.findByLabelText("Recording of the call");

it("loads the recording into an audio element on Play, playing from a live object URL", async () => {
  const { unmount } = render(wrap(<CallRecording call={call("501")} />));
  expect(screen.queryByLabelText("Recording of the call")).toBeNull();
  expect(made).toEqual([]);

  fireEvent.click(screen.getByRole("button", { name: "Play recording" }));

  const audio = await player();
  expect(audio).toBeInstanceOf(HTMLAudioElement);
  expect(audio).toHaveAttribute("controls");
  expect(audio).toHaveAttribute("autoplay");
  expect(audioFor).toHaveBeenCalledWith("501");
  expect(live()).toEqual([audio.getAttribute("src")]);

  unmount();
  expect(live()).toEqual([]);
});

it("revokes the object URL when the recording changes, and the last one on unmount", async () => {
  const { rerender, unmount } = render(wrap(<CallRecording call={call("501")} />));
  fireEvent.click(screen.getByRole("button", { name: "Play recording" }));
  const first = (await player()).getAttribute("src");
  expect(live()).toEqual([first]);

  rerender(wrap(<CallRecording call={call("502")} />));
  await waitFor(() => {
    expect(screen.queryByLabelText("Recording of the call")).toBeNull();
  });
  expect(live()).toEqual([]);

  fireEvent.click(screen.getByRole("button", { name: "Play recording" }));
  const second = (await player()).getAttribute("src");
  expect(audioFor).toHaveBeenLastCalledWith("502");
  expect(second).not.toBe(first);
  expect(live()).toEqual([second]);

  unmount();
  expect(live()).toEqual([]);
  expect(made.length).toBeGreaterThanOrEqual(2);
});
