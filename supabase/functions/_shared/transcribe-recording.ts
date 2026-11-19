// Transcribes a stored call recording through Lovable's AI gateway (#234, for the split test of
// #232; #235 reuses it for new calls). The recording is the copy the download step keeps in the
// private bucket under the call's ID (*_callsling_recordings.sql): 8 kHz mono 16-bit WAV, about
// 0.96 MB a minute. It stores nothing: it answers with the text and what the run cost.
//
// The gateway caps each request's audio (Lovable's AI docs: 25 MB for GPT Transcribe, 14 MB for
// Gemini 3.5 Transcribe), so a longer WAV is cut into WAVs under the cap, each at the quietest
// moment near its end, and the texts are joined in order. Plain Web APIs only, with the sign-in
// check, storage, the gateway and the clock passed in, so the edge function and the tests share it.

// The three arms of the split test (.scratch/leads-dashboard/research/02-call-transcription.md).
// Lovable's docs name the models only as "GPT Transcribe", "Gemini 3.5 Transcribe" and "Gemini
// 3.8 Flash"; the IDs below follow the gateway's provider/model form (google/gemini-3.8-flash is
// the one seen in use). A request may name another model of the arm's provider instead, so a
// wrong ID is fixed at run time, not by a redeploy.
export const ARMS = {
  "gpt-transcribe": {
    model: "openai/gpt-transcribe",
    endpoint: "transcriptions",
    // 25 MB, less a margin for the form around it.
    capBytes: 24_000_000,
  },
  "gemini-transcribe": {
    model: "google/gemini-3.5-transcribe",
    endpoint: "transcriptions",
    capBytes: 13_000_000,
  },
  // Sent as base64 inside JSON, a third larger, so its raw cap leaves the request under 14 MB.
  "gemini-flash-labelled": {
    model: "google/gemini-3.8-flash",
    endpoint: "chat",
    capBytes: 10_000_000,
  },
} as const;

export type Arm = keyof typeof ARMS;

// Parts sent to the gateway at once: a 40-minute call is 2-4 parts, which then fit the edge
// function's wall clock, while at most two parts' audio is held in memory as requests.
const PARALLEL_PARTS = 2;

const LABEL_PROMPT = [
  "Transcribe this phone call recording verbatim, in the language spoken.",
  "Someone phoned a business; start each turn on a new line with who is speaking:",
  '"Caller:" for the person who phoned, "Business:" for whoever answers for the business',
  "(a person, voicemail greeting or phone menu).",
  "Write every word as spoken, phone numbers as digits, and names and street names as heard.",
  "Write [inaudible] for words you can't make out. Output only the transcript: no headings,",
  "notes or summary.",
].join(" ");

export type TranscribeDeps = {
  // Whether the token is a real signed-in user's (the gateway's own check passes the project's
  // public key too).
  signedIn: (token: string) => Promise<boolean>;
  // The stored recording of the call, or null when none is kept.
  recording: (callId: string) => Promise<ArrayBuffer | null>;
  // One request to the gateway: a path under its /v1 and a multipart form or a JSON body.
  gateway: (path: string, body: FormData | Record<string, unknown>) => Promise<Response>;
  now: () => number;
};

export type TranscribeResult = {
  callId: string;
  arm: Arm;
  model: string;
  text: string;
  // Null when the recording isn't a WAV whose length can be read.
  audioSeconds: number | null;
  parts: number;
  elapsedMs: number;
  // Each part's usage as the gateway reported it, null where it reported none.
  usage: unknown[];
};

// capBytes: per-arm caps in place of ARMS', for the tests.
export async function handleTranscribeRequest(
  request: Request,
  deps: TranscribeDeps,
  { capBytes = {} as Partial<Record<Arm, number>> } = {},
): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return json(405, { error: "Only POST is accepted" });

  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!token || !(await deps.signedIn(token))) return json(401, { error: "Sign in first" });

  const sent: unknown = await request.json().catch(() => null);
  if (!isObject(sent)) return json(400, { error: "The request isn't a JSON object" });
  const { callId, arm, model: asked } = sent;
  if (typeof callId !== "string" || !/^[\w-]{1,64}$/.test(callId)) {
    return json(400, { error: "No CallSling call ID" });
  }
  if (typeof arm !== "string" || !(arm in ARMS)) {
    return json(400, { error: `The arm is one of: ${Object.keys(ARMS).join(", ")}` });
  }
  const spec = ARMS[arm as Arm];
  const provider = spec.model.split("/")[0]!;
  let model: string = spec.model;
  if (asked !== undefined) {
    if (typeof asked !== "string" || !new RegExp(`^${provider}/[a-z0-9][a-z0-9.-]{0,80}$`).test(asked)) {
      return json(400, { error: `The model, if named, is one of ${provider}'s, as ${provider}/<model>` });
    }
    model = asked;
  }

  const startedAt = deps.now();
  let audio: ArrayBuffer | null;
  try {
    audio = await deps.recording(callId);
  } catch (cause) {
    return json(500, { error: `The stored recording couldn't be read: ${reasonOf(cause)}` });
  }
  if (!audio) return json(404, { error: `No recording of call ${callId} is stored` });

  let parts: ArrayBuffer[];
  try {
    parts = splitWav(audio, capBytes[arm as Arm] ?? spec.capBytes);
  } catch (cause) {
    return json(422, { error: reasonOf(cause) });
  }
  audio = null;

  const results: { text: string; usage: unknown }[] = new Array(parts.length);
  let failure: { status: number | null; error: string } | null = null;
  let next = 0;
  const worker = async () => {
    while (!failure && next < parts.length) {
      const index = next++;
      const part = parts[index]!;
      const where = parts.length > 1 ? ` for part ${index + 1} of ${parts.length}` : "";
      try {
        const response = await deps.gateway(
          spec.endpoint === "transcriptions" ? "/audio/transcriptions" : "/chat/completions",
          spec.endpoint === "transcriptions"
            ? transcriptionForm(part, model, `${callId}-${index + 1}.wav`)
            : labelledChat(part, model, index, parts.length),
        );
        if (!response.ok) {
          const words = (await response.text().catch(() => "")).trim().slice(0, 500);
          failure ??= {
            status: response.status,
            error: `The AI gateway answered HTTP ${response.status}${where}${words ? `: ${words}` : ""}`,
          };
          return;
        }
        const read = await readAnswer(response);
        if (!read.text) {
          failure ??= { status: response.status, error: `The AI gateway's answer${where} has no text` };
          return;
        }
        results[index] = read;
      } catch (cause) {
        failure ??= { status: null, error: `The AI gateway couldn't be reached${where}: ${reasonOf(cause)}` };
        return;
      }
    }
  };
  const info = wavInfo(parts[0]!);
  const audioSeconds = info ? parts.reduce((sum, part) => sum + wavInfo(part)!.seconds, 0) : null;
  await Promise.all(Array.from({ length: Math.min(PARALLEL_PARTS, parts.length) }, worker));
  const elapsedMs = deps.now() - startedAt;
  if (failure) {
    const { status, error } = failure;
    return json(502, { callId, arm, model, error, gatewayStatus: status, parts: parts.length, elapsedMs });
  }

  const result: TranscribeResult = {
    callId,
    arm: arm as Arm,
    model,
    text: results.map((r) => r.text).join("\n"),
    audioSeconds: audioSeconds === null ? null : Math.round(audioSeconds * 1000) / 1000,
    parts: parts.length,
    elapsedMs,
    usage: results.map((r) => r.usage ?? null),
  };
  return json(200, result);
}

function transcriptionForm(part: ArrayBuffer, model: string, name: string): FormData {
  const form = new FormData();
  form.append("model", model);
  form.append("file", new File([part], name, { type: "audio/wav" }));
  return form;
}

function labelledChat(part: ArrayBuffer, model: string, index: number, count: number): Record<string, unknown> {
  const which =
    count > 1 ? ` This is part ${index + 1} of ${count} of one call, cut at a pause; label it the same way.` : "";
  return {
    model,
    temperature: 0,
    messages: [
      { role: "system", content: LABEL_PROMPT },
      {
        role: "user",
        content: [
          { type: "input_audio", input_audio: { data: base64(part), format: "wav" } },
          { type: "text", text: `Transcribe this call, labelling each turn Caller: or Business:.${which}` },
        ],
      },
    ],
  };
}

// The gateway answers a transcription as JSON ({text, usage}) or, streaming, as server-sent
// events ending in transcript.text.done; a chat as JSON choices.
async function readAnswer(response: Response): Promise<{ text: string; usage: unknown }> {
  const type = response.headers.get("content-type") ?? "";
  const body = await response.text();
  if (/text\/event-stream/i.test(type)) {
    let text = "";
    let usage: unknown = null;
    for (const line of body.split(/\r?\n/)) {
      const data = /^data:\s*(.*)$/.exec(line)?.[1];
      if (!data || data === "[DONE]") continue;
      const event: unknown = parseJson(data);
      if (!isObject(event)) continue;
      if (typeof event["delta"] === "string") text += event["delta"];
      if (event["type"] === "transcript.text.done" && typeof event["text"] === "string") text = event["text"];
      if (event["usage"] !== undefined) usage = event["usage"];
    }
    return { text: text.trim(), usage };
  }
  const answer = parseJson(body);
  if (!isObject(answer)) return { text: "", usage: null };
  const usage = answer["usage"] ?? null;
  if (typeof answer["text"] === "string") return { text: answer["text"].trim(), usage };
  const choices = answer["choices"];
  const first = Array.isArray(choices) && isObject(choices[0]) ? choices[0]["message"] : undefined;
  const content = isObject(first) ? first["content"] : undefined;
  return { text: typeof content === "string" ? content.trim() : "", usage };
}

// --- WAV ---------------------------------------------------------------------------------------

export type WavInfo = {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  dataOffset: number;
  dataBytes: number;
  seconds: number;
};

// A PCM WAV's format and where its samples are; null for anything else.
export function wavInfo(audio: ArrayBuffer): WavInfo | null {
  const view = new DataView(audio);
  if (audio.byteLength < 12 || tag(view, 0) !== "RIFF" || tag(view, 8) !== "WAVE") return null;
  let format: Omit<WavInfo, "dataOffset" | "dataBytes" | "seconds"> | null = null;
  for (let at = 12; at + 8 <= audio.byteLength; ) {
    const id = tag(view, at);
    const size = view.getUint32(at + 4, true);
    if (id === "fmt " && size >= 16) {
      if (view.getUint16(at + 8, true) !== 1) return null;
      format = {
        channels: view.getUint16(at + 10, true),
        sampleRate: view.getUint32(at + 12, true),
        bitsPerSample: view.getUint16(at + 22, true),
      };
    } else if (id === "data") {
      if (!format || !format.sampleRate || !format.channels || !format.bitsPerSample) return null;
      // A recording cut short says it is longer than it is.
      const dataBytes = Math.min(size, audio.byteLength - at - 8);
      const frame = format.channels * (format.bitsPerSample / 8);
      return { ...format, dataOffset: at + 8, dataBytes, seconds: dataBytes / frame / format.sampleRate };
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

// The audio as WAVs of at most capBytes each: whole when it fits, else cut into equal lengths,
// each cut moved to the quietest tenth of a second within 2.5 s of it, never past the cap.
export function splitWav(audio: ArrayBuffer, capBytes: number): ArrayBuffer[] {
  if (audio.byteLength <= capBytes) return [audio];
  const info = wavInfo(audio);
  if (!info) {
    throw new Error(
      `The recording is ${mb(audio.byteLength)}, over the arm's ${mb(capBytes)}, and isn't a PCM WAV that can be cut`,
    );
  }
  const frame = info.channels * (info.bitsPerSample / 8);
  const bytesPerSecond = frame * info.sampleRate;
  const maxData = Math.floor((capBytes - HEADER_BYTES) / frame) * frame;
  if (maxData < bytesPerSecond) throw new Error(`The arm's cap of ${mb(capBytes)} is under a second of audio`);
  const reach = Math.round(2.5 * info.sampleRate) * frame;
  // Parts a little under the cap, so moving a cut to a pause leaves the rest fitting.
  const count = Math.ceil(info.dataBytes / Math.max(maxData - reach, maxData * 0.9));
  const even = info.dataBytes / count;
  const samples = new Uint8Array(audio, info.dataOffset, info.dataBytes);

  const parts: ArrayBuffer[] = [];
  let start = 0;
  for (let i = 1; i <= count; i++) {
    let end = info.dataBytes;
    if (i < count) {
      const ideal = Math.round((i * even) / frame) * frame;
      // Never so early that what is left won't fit in the parts after this one.
      const from = Math.max(start + frame, ideal - reach, info.dataBytes - (count - i) * maxData);
      const to = Math.min(start + maxData, ideal + reach);
      end = quietestCut(samples, from, to, info, frame);
    }
    parts.push(wavOf(samples.subarray(start, end), info));
    start = end;
  }
  return parts;
}

const HEADER_BYTES = 44;

// The middle of the quietest 100 ms window between two byte offsets, by mean absolute level of
// the first channel; for anything but 16-bit audio, the end of the range.
function quietestCut(samples: Uint8Array, from: number, to: number, info: WavInfo, frame: number): number {
  if (info.bitsPerSample !== 16) return to - ((to - from) % frame);
  const view = new DataView(samples.buffer, samples.byteOffset, samples.byteLength);
  const window = Math.max(1, Math.round(info.sampleRate / 10));
  const first = Math.ceil(from / frame);
  const last = Math.floor(to / frame);
  if (last - first <= window) return last * frame;
  let level = 0;
  for (let f = first; f < first + window; f++) level += Math.abs(view.getInt16(f * frame, true));
  let best = level;
  let bestStart = first;
  for (let f = first + window; f < last; f++) {
    level += Math.abs(view.getInt16(f * frame, true)) - Math.abs(view.getInt16((f - window) * frame, true));
    if (level < best) {
      best = level;
      bestStart = f - window + 1;
    }
  }
  return (bestStart + Math.floor(window / 2)) * frame;
}

function wavOf(data: Uint8Array, info: WavInfo): ArrayBuffer {
  const out = new ArrayBuffer(HEADER_BYTES + data.byteLength);
  const view = new DataView(out);
  const frame = info.channels * (info.bitsPerSample / 8);
  const write = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  write(0, "RIFF");
  view.setUint32(4, 36 + data.byteLength, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, info.channels, true);
  view.setUint32(24, info.sampleRate, true);
  view.setUint32(28, info.sampleRate * frame, true);
  view.setUint16(32, frame, true);
  view.setUint16(34, info.bitsPerSample, true);
  write(36, "data");
  view.setUint32(40, data.byteLength, true);
  new Uint8Array(out, HEADER_BYTES).set(data);
  return out;
}

function tag(view: DataView, at: number): string {
  return String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
}

// Base64 a slice at a time: one String.fromCharCode over megabytes overflows the call stack.
function base64(bytes: ArrayBuffer): string {
  const all = new Uint8Array(bytes);
  const pieces: string[] = [];
  for (let i = 0; i < all.length; i += 0x8000) {
    pieces.push(String.fromCharCode(...all.subarray(i, i + 0x8000)));
  }
  return btoa(pieces.join(""));
}

function mb(bytes: number): string {
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "content-type": "application/json" },
  });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function reasonOf(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (isObject(cause) && typeof cause["message"] === "string") return cause["message"];
  return String(cause);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
