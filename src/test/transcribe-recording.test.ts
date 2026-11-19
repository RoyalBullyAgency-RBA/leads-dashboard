// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  ARMS,
  handleTranscribeRequest,
  splitWav,
  wavInfo,
  type TranscribeDeps,
} from "../../supabase/functions/_shared/transcribe-recording";

// A made-up recording in CallSling's shape: 8 kHz mono 16-bit PCM WAV. Each second is a tone,
// except the seconds listed in `quiet`, which are silence.
function wav(seconds: number, { quiet = [] as number[] } = {}): ArrayBuffer {
  const rate = 8000;
  const samples = seconds * rate;
  const buffer = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(buffer);
  const text = (at: number, s: string) =>
    [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i++) {
    const silent = quiet.includes(Math.floor(i / rate));
    view.setInt16(44 + i * 2, silent ? 0 : Math.round(8000 * Math.sin(i / 3)), true);
  }
  return buffer;
}

type Sent = { path: string; body: FormData | Record<string, unknown> };

function deps(
  overrides: Partial<TranscribeDeps> & { answers?: (sent: Sent, n: number) => Response } = {},
) {
  const sent: Sent[] = [];
  const { answers, ...rest } = overrides;
  let clock = 1_000;
  const d: TranscribeDeps = {
    signedIn: async (token) => token === "user-token",
    recording: async (callId) => (callId === "111" ? wav(5) : null),
    gateway: async (path, body) => {
      sent.push({ path, body });
      if (answers) return answers({ path, body }, sent.length);
      if (path === "/audio/transcriptions") {
        return Response.json({ text: `part ${sent.length}`, usage: { seconds: 5 } });
      }
      return Response.json({
        choices: [{ message: { content: `Caller: part ${sent.length}` } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      });
    },
    now: () => (clock += 250),
    ...rest,
  };
  return { deps: d, sent };
}

function post(body: unknown, token: string | null = "user-token") {
  return new Request("https://edge.test/transcribe-recording", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe("transcribe-recording", () => {
  it("refuses a caller who isn't signed in, and the project's public key alone", async () => {
    const { deps: d, sent } = deps();
    for (const token of [null, "publishable-key"]) {
      const response = await handleTranscribeRequest(
        post({ callId: "111", arm: "gpt-transcribe" }, token),
        d,
      );
      expect(response.status).toBe(401);
    }
    expect(sent).toHaveLength(0);
  });

  it("refuses an arm it doesn't know, and a call with no stored recording", async () => {
    const { deps: d, sent } = deps();
    expect((await handleTranscribeRequest(post({ callId: "111", arm: "whisper" }), d)).status).toBe(
      400,
    );
    const missing = await handleTranscribeRequest(
      post({ callId: "999", arm: "gpt-transcribe" }),
      d,
    );
    expect(missing.status).toBe(404);
    expect(sent).toHaveLength(0);
  });

  it("sends a short WAV to the transcriptions endpoint whole, and reports text, model, seconds and usage", async () => {
    const { deps: d, sent } = deps();
    const response = await handleTranscribeRequest(
      post({ callId: "111", arm: "gpt-transcribe" }),
      d,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      callId: "111",
      arm: "gpt-transcribe",
      model: ARMS["gpt-transcribe"].model,
      text: "part 1",
      audioSeconds: 5,
      parts: 1,
      elapsedMs: 250,
      usage: [{ seconds: 5 }],
    });
    expect(sent).toHaveLength(1);
    const form = sent[0]!.body as FormData;
    expect(sent[0]!.path).toBe("/audio/transcriptions");
    expect(form.get("model")).toBe(ARMS["gpt-transcribe"].model);
    const file = form.get("file") as File;
    expect(file.type).toBe("audio/wav");
    expect(file.size).toBe(44 + 5 * 8000 * 2);
  });

  it("asks Gemini Flash for Caller and Business labels, with the audio as base64 WAV", async () => {
    const { deps: d, sent } = deps();
    const response = await handleTranscribeRequest(
      post({ callId: "111", arm: "gemini-flash-labelled" }),
      d,
    );
    const body = await response.json();
    expect(body.text).toBe("Caller: part 1");
    expect(body.usage).toEqual([{ prompt_tokens: 10, completion_tokens: 5 }]);
    expect(sent[0]!.path).toBe("/chat/completions");
    const request = sent[0]!.body as {
      model: string;
      messages: { role: string; content: unknown }[];
    };
    expect(request.model).toBe(ARMS["gemini-flash-labelled"].model);
    expect(JSON.stringify(request.messages)).toMatch(/Caller:.*Business:/);
    const audio = (
      request.messages[1]!.content as {
        type: string;
        input_audio?: { data: string; format: string };
      }[]
    ).find((part) => part.type === "input_audio")!.input_audio!;
    expect(audio.format).toBe("wav");
    expect(atob(audio.data).length).toBe(44 + 5 * 8000 * 2);
  });

  it("splits a WAV over the arm's cap into WAVs under it, at a quiet moment, and joins the texts in order", async () => {
    // 60 s of audio with a cap of 25 s' worth: three parts. Second 19 and 39 are quiet.
    const long = wav(60, { quiet: [19, 39] });
    const cap = 44 + 25 * 16000;
    const { deps: d, sent } = deps({ recording: async () => long });
    const response = await handleTranscribeRequest(
      post({ callId: "222", arm: "gemini-transcribe" }),
      d,
      {
        capBytes: { "gemini-transcribe": cap },
      },
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.parts).toBe(3);
    expect(body.audioSeconds).toBe(60);
    expect(body.text).toBe("part 1\npart 2\npart 3");
    const files = sent.map((s) => (s.body as FormData).get("file") as File);
    for (const file of files) expect(file.size).toBeLessThanOrEqual(cap);
    const seconds = await Promise.all(
      files.map(async (f) => wavInfo(await f.arrayBuffer())!.seconds),
    );
    expect(seconds.reduce((a, b) => a + b, 0)).toBeCloseTo(60, 5);
    // The cuts fall inside the quiet seconds, not mid-tone.
    expect(seconds[0]).toBeGreaterThanOrEqual(19);
    expect(seconds[0]).toBeLessThanOrEqual(20);
    expect(seconds[0]! + seconds[1]!).toBeGreaterThanOrEqual(39);
    expect(seconds[0]! + seconds[1]!).toBeLessThanOrEqual(40);
  });

  it("reports a gateway error with its status and words, instead of a partial text", async () => {
    const long = wav(60);
    const { deps: d } = deps({
      recording: async () => long,
      answers: (_sent, n) =>
        n === 2
          ? new Response("Payment required: add credits", { status: 402 })
          : Response.json({ text: "ok" }),
    });
    const response = await handleTranscribeRequest(
      post({ callId: "222", arm: "gpt-transcribe" }),
      d,
      {
        capBytes: { "gpt-transcribe": 44 + 25 * 16000 },
      },
    );
    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body.gatewayStatus).toBe(402);
    expect(body.error).toMatch(/HTTP 402/);
    expect(body.error).toMatch(/Payment required/);
    expect(body.text).toBeUndefined();
  });

  it("reports a gateway that can't be reached, and an answer with no text", async () => {
    const down = deps({
      answers: () => {
        throw new Error("connection reset");
      },
    });
    const unreachable = await handleTranscribeRequest(
      post({ callId: "111", arm: "gpt-transcribe" }),
      down.deps,
    );
    expect(unreachable.status).toBe(502);
    expect((await unreachable.json()).error).toMatch(/connection reset/);

    const empty = deps({ answers: () => Response.json({ nothing: true }) });
    const blank = await handleTranscribeRequest(
      post({ callId: "111", arm: "gpt-transcribe" }),
      empty.deps,
    );
    expect(blank.status).toBe(502);
    expect((await blank.json()).error).toMatch(/no text/i);
  });

  it("reads a transcript the gateway streams as server-sent events", async () => {
    const stream = [
      'data: {"type":"transcript.text.delta","delta":"Hello "}',
      'data: {"type":"transcript.text.delta","delta":"there"}',
      'data: {"type":"transcript.text.done","text":"Hello there","usage":{"seconds":5}}',
      "data: [DONE]",
      "",
    ].join("\n\n");
    const { deps: d } = deps({
      answers: () => new Response(stream, { headers: { "content-type": "text/event-stream" } }),
    });
    const body = await (
      await handleTranscribeRequest(post({ callId: "111", arm: "gpt-transcribe" }), d)
    ).json();
    expect(body.text).toBe("Hello there");
    expect(body.usage).toEqual([{ seconds: 5 }]);
  });

  it("takes a model name for the arm's own provider only", async () => {
    const { deps: d, sent } = deps();
    const ok = await handleTranscribeRequest(
      post({ callId: "111", arm: "gpt-transcribe", model: "openai/gpt-transcribe-2" }),
      d,
    );
    expect((await ok.json()).model).toBe("openai/gpt-transcribe-2");
    expect((sent[0]!.body as FormData).get("model")).toBe("openai/gpt-transcribe-2");
    const other = await handleTranscribeRequest(
      post({ callId: "111", arm: "gpt-transcribe", model: "google/gemini-4-argon" }),
      d,
    );
    expect(other.status).toBe(400);
  });
});

describe("splitWav", () => {
  it("leaves a WAV under the cap whole", () => {
    const audio = wav(3);
    const parts = splitWav(audio, 10_000_000);
    expect(parts).toHaveLength(1);
    expect(parts[0]!.byteLength).toBe(audio.byteLength);
  });

  it("refuses audio that isn't PCM WAV once it is over the cap", () => {
    const mp3 = new Uint8Array(2000).fill(7).buffer;
    expect(splitWav(mp3, 5000)).toHaveLength(1);
    expect(() => splitWav(mp3, 1000)).toThrow(/WAV/);
  });
});
