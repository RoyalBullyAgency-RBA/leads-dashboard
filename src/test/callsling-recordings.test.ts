// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  GONE_AFTER_MS,
  RECORDING_GAP_MS,
  audioSourceOf,
  handleRecordingsRequest,
  runRecordings,
  type FailureMark,
  type Queued,
  type RecordingDeps,
  type RecordingsRequestDeps,
} from "../../supabase/functions/_shared/callsling-recordings";

const START = Date.parse("2026-10-22T20:00:00Z");

// The recording page CallSling serves for a call (2026-10-22, read from Lovable Cloud), with a
// made-up recording ID. The first <audio> is inside an HTML comment and points at a `.wav` address
// that answers 404; the live player's <source> is the same address without `.wav` (#65).
function recordingPage(audio: string) {
  return `<!DOCTYPE script PUBLIC "-//W3C//DTD HTML 4.01 Transitional//EN" "http://www.w3.org/TR/html4/loose.dtd">
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<!-- <script type="text/javascript" src="js/jquery-1.4.2.js"></script>
<link rel="stylesheet" href="media/build/mediaelementplayer.min.css" /> -->
</head>
<body>
<!--
 <audio id="player2" src="${audio}.wav" type="audio/wav" controls="controls" style="width:100% !important;">
</audio> -->

<audio controls  style="width:100% !important;">
 <source src="${audio}" type="audio/ogg">
 <source src="${audio}" type="audio/wav" >
Your browser does not support the audio element.
</audio>
</body>
 </html>
`;
}

const S3 = "https://callsling-recording.s3.amazonaws.com";

// A fake web: each address answers what the test gives it, and everything else 404. Each fetch is
// recorded with the fake clock's time.
function fakeWeb(pages: Record<string, () => Response>) {
  let clock = START;
  const fetched: { at: number; url: string }[] = [];
  const fetchFn: RecordingDeps["fetch"] = async (url) => {
    fetched.push({ at: clock, url });
    const page = pages[url];
    return page ? page() : new Response("<Error><Code>NoSuchKey</Code></Error>", { status: 404 });
  };
  return {
    fetched,
    fetch: fetchFn,
    now: () => clock,
    sleep: async (ms: number) => {
      clock += ms;
    },
    tick: (ms: number) => {
      clock += ms;
    },
  };
}

const html = (body: string) => () =>
  new Response(body, { headers: { "content-type": "text/html; charset=UTF-8" } });
const wav = (bytes: number[]) => () =>
  new Response(new Uint8Array(bytes), { headers: { "content-type": "audio/x-wav" } });

// A queue of recordings to download, taken one at a time as the database hands them out, and
// what the download step did with each.
function fakeQueue(queued: Queued[]) {
  const waiting = [...queued];
  const kept = new Map<string, { audio: number[]; contentType: string }>();
  const stored: { callId: string; bytes: number; contentType: string }[] = [];
  const failed: { callId: string; reason: string }[] = [];
  const marks = new Map<string, FailureMark>();
  return {
    kept,
    stored,
    failed,
    marks,
    deps: {
      claim: async () => waiting.shift() ?? null,
      keep: async (callId: string, audio: ArrayBuffer, contentType: string) => {
        kept.set(callId, { audio: [...new Uint8Array(audio)], contentType });
      },
      stored: async (callId: string, file: { bytes: number; contentType: string }) => {
        stored.push({ callId, ...file });
      },
      failed: async (callId: string, reason: string, mark: FailureMark) => {
        failed.push({ callId, reason });
        marks.set(callId, mark);
      },
    },
  };
}

const queued = (callId: string, attempts = 1, firstNotFoundAt: string | null = null): Queued => ({
  callId,
  recordingUrl: `https://callsling.com/recording-${callId}`,
  attempts,
  firstNotFoundAt,
});

describe("audioSourceOf", () => {
  it("reads the live player's source, not the commented-out .wav one", () => {
    expect(audioSourceOf(recordingPage(`${S3}/RE0001`), "https://callsling.com/recording-1")).toBe(
      `${S3}/RE0001`,
    );
  });

  it("reads an <audio src> when there is no <source>", () => {
    const page = `<audio controls src='/files/RE0002'></audio>`;
    expect(audioSourceOf(page, "https://callsling.com/recording-2")).toBe(
      "https://callsling.com/files/RE0002",
    );
  });

  it("finds nothing on a page with no player, or with only a commented-out one", () => {
    expect(audioSourceOf("<html><body>Not found</body></html>", "https://callsling.com/x")).toBe(
      null,
    );
    expect(
      audioSourceOf(`<!-- <audio src="${S3}/RE3.wav"></audio> -->`, "https://callsling.com/x"),
    ).toBe(null);
  });

  it("refuses an address that isn't web audio", () => {
    expect(
      audioSourceOf(`<audio><source src="javascript:alert(1)"></audio>`, "https://callsling.com/x"),
    ).toBe(null);
  });
});

describe("runRecordings", () => {
  it("copies each queued recording from its page's audio, unchanged, under its call's ID", async () => {
    const web = fakeWeb({
      "https://callsling.com/recording-101": html(recordingPage(`${S3}/RE101`)),
      [`${S3}/RE101`]: wav([82, 73, 70, 70, 1, 2, 3]),
      "https://callsling.com/recording-102": html(recordingPage(`${S3}/RE102`)),
      [`${S3}/RE102`]: wav([82, 73, 70, 70, 9]),
    });
    const queue = fakeQueue([queued("101"), queued("102")]);

    const run = await runRecordings({ ...queue.deps, ...web });

    expect(run).toMatchObject({ outcome: "done", stored: 2, failed: 0 });
    expect(queue.kept.get("101")).toEqual({
      audio: [82, 73, 70, 70, 1, 2, 3],
      contentType: "audio/x-wav",
    });
    expect(queue.stored).toEqual([
      { callId: "101", bytes: 7, contentType: "audio/x-wav" },
      { callId: "102", bytes: 5, contentType: "audio/x-wav" },
    ]);
    // The commented-out .wav address is never asked for.
    expect(web.fetched.map((f) => f.url)).not.toContain(`${S3}/RE101.wav`);
  });

  it("waits between recordings, so CallSling is asked at an even pace", async () => {
    const web = fakeWeb({
      "https://callsling.com/recording-1": html(recordingPage(`${S3}/RE1`)),
      [`${S3}/RE1`]: wav([1]),
      "https://callsling.com/recording-2": html(recordingPage(`${S3}/RE2`)),
      [`${S3}/RE2`]: wav([2]),
    });
    const queue = fakeQueue([queued("1"), queued("2")]);

    await runRecordings({ ...queue.deps, ...web });

    const pages = web.fetched.filter((f) => f.url.startsWith("https://callsling.com/"));
    expect(pages[1]!.at - pages[0]!.at).toBeGreaterThanOrEqual(RECORDING_GAP_MS);
  });

  it("marks a recording it couldn't copy as failed, with why, and carries on with the next", async () => {
    const web = fakeWeb({
      // A Twilio-era recording whose page still answers, but whose audio is gone (#65).
      "https://callsling.com/recording-201": html(recordingPage(`${S3}/RE201`)),
      "https://callsling.com/recording-202": html("<html><body>No recording</body></html>"),
      "https://callsling.com/recording-204": html(recordingPage(`${S3}/RE204`)),
      [`${S3}/RE204`]: wav([4]),
    });
    const queue = fakeQueue([queued("201"), queued("202"), queued("203"), queued("204")]);

    const run = await runRecordings({ ...queue.deps, ...web });

    expect(run).toMatchObject({ outcome: "done", stored: 1, failed: 3 });
    expect(queue.failed).toEqual([
      { callId: "201", reason: "CallSling's audio file answered HTTP 404." },
      { callId: "202", reason: "CallSling's recording page has no audio player." },
      { callId: "203", reason: "CallSling's recording page answered HTTP 404." },
    ]);
    expect(queue.stored.map((s) => s.callId)).toEqual(["204"]);
  });

  it("refuses a web page where the audio should be", async () => {
    const web = fakeWeb({
      "https://callsling.com/recording-301": html(recordingPage(`${S3}/RE301`)),
      [`${S3}/RE301`]: html("<html>Sign in</html>"),
    });
    const queue = fakeQueue([queued("301")]);

    await runRecordings({ ...queue.deps, ...web });

    expect(queue.failed).toEqual([
      {
        callId: "301",
        reason: "CallSling's audio file is a web page (text/html; charset=UTF-8), not audio.",
      },
    ]);
    expect(queue.kept.size).toBe(0);
  });

  it("keeps a link that is itself the audio as it is", async () => {
    const web = fakeWeb({ "https://callsling.com/recording-401": wav([7, 7]) });
    const queue = fakeQueue([queued("401")]);

    await runRecordings({ ...queue.deps, ...web });

    expect(queue.kept.get("401")).toEqual({ audio: [7, 7], contentType: "audio/x-wav" });
  });

  it("records a network failure or a failed upload as the call's failure, not the run's", async () => {
    const web = fakeWeb({
      "https://callsling.com/recording-501": () => {
        throw new TypeError("error sending request: connection reset");
      },
      "https://callsling.com/recording-502": html(recordingPage(`${S3}/RE502`)),
      [`${S3}/RE502`]: wav([5]),
    });
    const queue = fakeQueue([queued("501"), queued("502")]);
    queue.deps.keep = async () => {
      throw new Error("The object exceeded the maximum allowed size");
    };

    const run = await runRecordings({ ...queue.deps, ...web });

    expect(run.outcome).toBe("done");
    expect(queue.failed).toEqual([
      {
        callId: "501",
        reason: "Couldn't reach CallSling: error sending request: connection reset",
      },
      {
        callId: "502",
        reason:
          "Couldn't keep it in the app's storage: The object exceeded the maximum allowed size",
      },
    ]);
  });

  it("takes no recording after the run's time limit; the rest wait in the queue for the next run", async () => {
    const pages: Record<string, () => Response> = {};
    const queue: Queued[] = [];
    for (let i = 1; i <= 10; i++) {
      pages[`https://callsling.com/recording-${i}`] = html(recordingPage(`${S3}/RE${i}`));
      pages[`${S3}/RE${i}`] = wav([i]);
      queue.push(queued(String(i)));
    }
    const web = fakeWeb(pages);
    const fake = fakeQueue(queue);
    let claimed = 0;
    const claim = fake.deps.claim;
    fake.deps.claim = async () => {
      claimed++;
      return claim();
    };

    const run = await runRecordings({ ...fake.deps, ...web }, { budgetMs: 3 * RECORDING_GAP_MS });

    expect(run.outcome).toBe("out-of-time");
    expect(run.stored).toBe(3);
    // A recording is claimed only once there's time to copy it, so none is held by a run that ended.
    expect(claimed).toBe(3);
  });

  it("finishes at once when nothing is queued", async () => {
    const web = fakeWeb({});
    const queue = fakeQueue([]);

    const run = await runRecordings({ ...queue.deps, ...web });

    expect(run).toEqual({
      outcome: "done",
      stored: 0,
      failed: 0,
      message: "No recording was waiting.",
    });
    expect(web.fetched).toEqual([]);
  });
});

// #99: a recording CallSling no longer has is given up on after 3 tries over a day of 404s.
describe("recordings CallSling no longer has", () => {
  const AT = (hours: number) => new Date(START + hours * 3_600_000).toISOString();

  it("retries a 404 inside its first day, noting when the 404s began", async () => {
    const web = fakeWeb({});
    const queue = fakeQueue([queued("601")]);

    await runRecordings({ ...queue.deps, ...web });

    expect(queue.failed).toEqual([
      { callId: "601", reason: "CallSling's recording page answered HTTP 404." },
    ]);
    expect(queue.marks.get("601")).toEqual({ firstNotFoundAt: AT(0), gone: false });
  });

  it("keeps when the 404s began, and isn't gone after 3 tries inside a day", async () => {
    const web = fakeWeb({});
    web.tick(20 * 3_600_000);
    const queue = fakeQueue([queued("602", 3, AT(0))]);

    await runRecordings({ ...queue.deps, ...web });

    expect(queue.marks.get("602")).toEqual({ firstNotFoundAt: AT(0), gone: false });
  });

  it("marks a recording gone on a 404 once it has failed 3 tries and the first 404 was a day before", async () => {
    const web = fakeWeb({
      "https://callsling.com/recording-603": html(recordingPage(`${S3}/RE603`)),
    });
    web.tick(GONE_AFTER_MS);
    const queue = fakeQueue([queued("603", 3, AT(0))]);

    await runRecordings({ ...queue.deps, ...web });

    // The audio file answered 404 here, not the page: either counts.
    expect(queue.failed).toEqual([
      { callId: "603", reason: "CallSling's audio file answered HTTP 404." },
    ]);
    expect(queue.marks.get("603")).toEqual({ firstNotFoundAt: AT(0), gone: true });
  });

  it("isn't gone on its second try, however long the 404s have gone on", async () => {
    const web = fakeWeb({});
    web.tick(3 * GONE_AFTER_MS);
    const queue = fakeQueue([queued("604", 2, AT(0))]);

    await runRecordings({ ...queue.deps, ...web });

    expect(queue.marks.get("604")?.gone).toBe(false);
  });

  it("starts the day over after a failure that isn't a 404", async () => {
    const web = fakeWeb({
      "https://callsling.com/recording-605": html("<html><body>No recording</body></html>"),
      "https://callsling.com/recording-606": () => new Response("busy", { status: 503 }),
    });
    web.tick(GONE_AFTER_MS);
    const queue = fakeQueue([queued("605", 5, AT(0)), queued("606", 5, AT(0))]);

    await runRecordings({ ...queue.deps, ...web });

    expect(queue.marks.get("605")).toEqual({ firstNotFoundAt: null, gone: false });
    expect(queue.marks.get("606")).toEqual({ firstNotFoundAt: null, gone: false });
  });
});

describe("handleRecordingsRequest", () => {
  const request = (body: unknown, method = "POST") =>
    new Request("https://example.test/functions/v1/callsling-recordings", {
      method,
      body: method === "POST" ? JSON.stringify(body) : null,
    });

  function deps(tickets: string[]): RecordingsRequestDeps {
    const web = fakeWeb({
      "https://callsling.com/recording-1": html(recordingPage(`${S3}/RE1`)),
      [`${S3}/RE1`]: wav([1]),
    });
    return {
      ...fakeQueue([queued("1")]).deps,
      ...web,
      recordHealth: async () => {},
      redeem: async (ticket) => {
        const at = tickets.indexOf(ticket);
        if (at < 0) return false;
        tickets.splice(at, 1);
        return true;
      },
    };
  }

  it("runs only for a ticket the timer issued, once", async () => {
    const d = deps(["t-1"]);

    const first = await handleRecordingsRequest(request({ ticket: "t-1" }), d);
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ outcome: "done", stored: 1 });

    const again = await handleRecordingsRequest(request({ ticket: "t-1" }), d);
    expect(again.status).toBe(401);
    expect(await again.json()).toEqual({ error: "Only the recordings timer may start it" });
  });

  it("refuses anything but a POST, and a request without a ticket", async () => {
    expect((await handleRecordingsRequest(request(null, "GET"), deps([]))).status).toBe(405);
    expect((await handleRecordingsRequest(request({}), deps([]))).status).toBe(401);
  });

  it("says why a run broke off, when the queue itself can't be read", async () => {
    const d = deps(["t-2"]);
    d.claim = async () => {
      throw new Error("permission denied for table callsling_recordings");
    };

    const answer = await handleRecordingsRequest(request({ ticket: "t-2" }), d);

    expect(answer.status).toBe(200);
    expect(await answer.json()).toMatchObject({
      outcome: "failed",
      message:
        "The recordings queue couldn't be read: permission denied for table callsling_recordings",
    });
  });

  it("records Health's recordings row after each run, and keeps the run's result if it can't", async () => {
    const d = deps(["t-3", "t-4"]);
    let recorded = 0;
    d.recordHealth = async () => {
      recorded++;
    };
    await handleRecordingsRequest(request({ ticket: "t-3" }), d);
    expect(recorded).toBe(1);

    d.recordHealth = async () => {
      throw new Error("Health is unreachable");
    };
    const answer = await handleRecordingsRequest(request({ ticket: "t-4" }), d);
    expect(answer.status).toBe(200);
    expect(await answer.json()).toMatchObject({ outcome: "done" });
  });
});
