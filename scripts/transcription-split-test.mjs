// The transcription split test (#234, for #232): about 20 stored recordings, each transcribed by
// the three arms of the transcribe-recording edge function and by the local Qwen3-ASR, then
// scored on phone numbers, names, street names and speaker labels against a reference Stefan
// checks. Run it by hand, from the main checkout, after transcribe-recording is deployed:
//
//   node scripts/transcription-split-test.mjs [step] [options]
//
// Steps, in order (no step runs them all; each skips what it has already done, so a rerun
// resumes):
//   pick       choose the recordings by length and answered status, never by content
//   cloud      each recording through each arm of transcribe-recording (spends gateway credits)
//   local      the same recordings through the local Qwen3-ASR on the GPU (no credits)
//   reference  draft the reference from what the transcripts agree on, for Stefan to check
//   score      counts per arm, and time per audio minute; no caller data
//
// Options: --arms gpt-transcribe,gemini-transcribe,gemini-flash-labelled   --model <arm>=<model>
//          --count 20   --repick   --redraft
//
// Sign-in: LEADS_ACCESS_TOKEN, a signed-in session's access token (a browser's), or else the
// app's email and password at a prompt, as scripts/load-callsling-history.mjs asks; neither is
// kept. Everything it writes goes in .scratch/leads-dashboard/transcription-split-test/, whose
// .gitignore is `*`: call IDs, transcripts and timings. It prints counts only.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir, platform } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";
import {
  DRAFT,
  draftReference,
  pickRecordings,
  scoreArm,
  sumUsage,
} from "./transcription-split-test-lib.ts";

const ARMS = ["gpt-transcribe", "gemini-transcribe", "gemini-flash-labelled"];
const FOLDER = ".scratch/leads-dashboard/transcription-split-test";
const BUCKET = "callsling-recordings";
const QWEN_SCRIPT =
  process.env.QWEN_RUN_BATCH ?? ".scratch/leads-dashboard/transcripts-qwen/run_batch.py";
const QWEN_PYTHON =
  process.env.QWEN_PYTHON ??
  join(
    homedir(),
    ".local/share/transcription/.venv",
    platform() === "win32" ? "Scripts/python.exe" : "bin/python",
  );

const args = process.argv.slice(2);
const step = args[0] && !args[0].startsWith("--") ? args[0] : "all";
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const flag = (name) => args.includes(`--${name}`);
const arms = (option("arms") ?? ARMS.join(",")).split(",");
for (const arm of arms)
  if (!ARMS.includes(arm)) fail(`No arm ${arm}; the arms are ${ARMS.join(", ")}.`);
const models = Object.fromEntries(
  args.flatMap((a, i) => (a === "--model" ? [args[i + 1].split("=")] : [])),
);

mkdirSync(FOLDER, { recursive: true });
writeFileSync(join(FOLDER, ".gitignore"), "*\n");
const file = (...parts) => join(FOLDER, ...parts);
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const writeJson = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + "\n");

// The app session, once signed in (signIn below).
let session = null;

const steps = { pick, cloud, local, reference, score };
if (step !== "all" && !steps[step])
  fail(`No step ${step}; the steps are ${Object.keys(steps).join(", ")}.`);
for (const name of step === "all" ? Object.keys(steps) : [step]) await steps[name]();
await session?.signOut?.();

// --- Steps ---------------------------------------------------------------------------------------

async function pick() {
  if (existsSync(file("calls.json")) && !flag("repick")) {
    console.log(
      `pick: ${readJson(file("calls.json")).length} recordings already chosen (--repick to choose again).`,
    );
    return;
  }
  const api = await signIn();
  const recordings = await api.rows(
    "callsling_recordings",
    "select=call_id,bytes,content_type&stored_at=not.is.null&gone_at=is.null&order=call_id",
  );
  const calls = await api.rows(
    "callsling_api_rows",
    "select=callsling_id,read_at,status:payload->>call_status,duration:payload->>call_duration" +
      "&kind=eq.call&callsling_id=not.is.null&order=read_at.desc",
  );
  // Each call's newest status and length, as the app's newest read of it says.
  const latest = new Map();
  for (const row of calls) if (!latest.has(row.callsling_id)) latest.set(row.callsling_id, row);
  const candidates = recordings.flatMap((r) => {
    const call = latest.get(r.call_id);
    if (!call) return [];
    // A WAV's own length, which is what gets transcribed; else the length CallSling gives.
    const wav = /wav/i.test(r.content_type ?? "") && Number(r.bytes) > 44;
    const seconds = wav ? (Number(r.bytes) - 44) / 16000 : Number(call.duration);
    return Number.isFinite(seconds) ? [{ callId: r.call_id, seconds, status: call.status }] : [];
  });
  const picked = pickRecordings(candidates, { count: Number(option("count") ?? 20) });
  writeJson(file("calls.json"), picked);
  const minutes = picked.map((c) => c.seconds / 60);
  console.log(
    `pick: ${picked.length} of ${candidates.length} stored recordings, ${minutes.filter((m) => m > 10).length} over 10 min, ` +
      `${Math.min(...minutes).toFixed(1)}-${Math.max(...minutes).toFixed(1)} min, ${sum(minutes).toFixed(0)} min in all.`,
  );
}

async function cloud() {
  const picked = chosen();
  const api = await signIn();
  for (const arm of arms) {
    mkdirSync(file(arm), { recursive: true });
    let n = 0;
    for (const { callId } of picked) {
      n++;
      const done = file(arm, `${callId}.json`);
      if (existsSync(done)) continue;
      const body = { callId, arm, ...(models[arm] ? { model: models[arm] } : {}) };
      const started = Date.now();
      const response = await fetch(`${api.url}/functions/v1/transcribe-recording`, {
        method: "POST",
        headers: { ...api.headers, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const answer = await response
        .json()
        .catch(() => ({ error: `HTTP ${response.status}, not JSON` }));
      const where = `${arm} ${n}/${picked.length}`;
      if (!response.ok) {
        writeJson(file(arm, `${callId}.error.json`), { status: response.status, ...answer });
        console.log(`${where}: HTTP ${response.status}: ${answer.error ?? "no reason given"}`);
        if (
          response.status === 401 ||
          response.status === 402 ||
          (response.status === 404 && !answer.error)
        ) {
          fail("Stopped: sign in again, add credits, or deploy transcribe-recording first.");
        }
        continue;
      }
      writeJson(done, { ...answer, roundTripMs: Date.now() - started });
      console.log(
        `${where}: ${answer.parts} part(s), ${(answer.audioSeconds / 60).toFixed(1)} min audio in ` +
          `${(answer.elapsedMs / 1000).toFixed(1)} s, ${answer.text.length} characters`,
      );
    }
  }
}

async function local() {
  const picked = chosen();
  if (existsSync(file("qwen", "run.json"))) {
    console.log("local: Qwen3-ASR has already run on these recordings.");
    return;
  }
  const running = runningBatches();
  if (running > 0) {
    fail(
      `local: another run_batch.py is running (${running} process(es)); the GPU takes one job at a time. ` +
        "Run this step again once it finishes.",
    );
  }
  if (!existsSync(QWEN_SCRIPT)) fail(`local: no ${QWEN_SCRIPT}; set QWEN_RUN_BATCH to it.`);
  if (!existsSync(QWEN_PYTHON))
    fail(`local: no Python at ${QWEN_PYTHON}; set QWEN_PYTHON to the transcription venv's.`);

  const api = await signIn();
  mkdirSync(file("recordings"), { recursive: true });
  for (const { callId } of picked) {
    const target = file("recordings", `${callId}.wav`);
    if (existsSync(target)) continue;
    const response = await fetch(`${api.url}/storage/v1/object/authenticated/${BUCKET}/${callId}`, {
      headers: api.headers,
    });
    if (!response.ok)
      fail(`local: recording ${callId} couldn't be downloaded: HTTP ${response.status}`);
    writeFileSync(target, Buffer.from(await response.arrayBuffer()));
  }
  console.log(
    `local: ${picked.length} recordings copied; Qwen3-ASR starts (its model loads first).`,
  );
  const started = Date.now();
  const code = await new Promise((resolve) => {
    spawn(QWEN_PYTHON, ["-I", QWEN_SCRIPT, file("recordings"), file("qwen")], {
      stdio: "inherit",
    }).on("close", resolve);
  });
  if (code !== 0) fail(`local: run_batch.py ended with code ${code}; rerunning resumes it.`);
  writeJson(file("qwen", "run.json"), {
    wallSeconds: (Date.now() - started) / 1000,
    finishedAt: new Date().toISOString(),
  });
}

async function reference() {
  const target = file("reference.json");
  if (existsSync(target)) {
    const current = readJson(target);
    if (current.status !== DRAFT) {
      console.log(`reference: kept as it is (${current.status}).`);
      return;
    }
    if (!flag("redraft")) {
      console.log("reference: a draft exists (--redraft to draft it again from the transcripts).");
      return;
    }
  }
  const texts = {};
  for (const [source, perCall] of Object.entries(allTexts())) {
    for (const [callId, text] of Object.entries(perCall)) (texts[callId] ??= {})[source] = text;
  }
  const drafted = draftReference(texts);
  writeJson(target, drafted);
  const n = (key) => sum(Object.values(drafted.calls).map((c) => c[key].length));
  console.log(
    `reference: drafted for ${Object.keys(drafted.calls).length} calls (${n("phones")} phone numbers, ${n("names")} names, ` +
      `${n("streets")} street names). It is marked "${DRAFT}": Stefan checks it against the recordings.`,
  );
}

function score() {
  if (!existsSync(file("reference.json"))) fail("score: no reference yet; run the reference step.");
  const ref = readJson(file("reference.json"));
  const texts = allTexts();
  const rows = [];
  for (const [source, perCall] of Object.entries(texts)) {
    const s = scoreArm(perCall, ref);
    const timing = timingOf(source, Object.keys(perCall));
    rows.push({ source, ...s, ...timing });
  }
  writeJson(file("scores.json"), {
    reference: ref.status,
    scoredAt: new Date().toISOString(),
    rows,
  });

  const t = (x) => `${x.matched}/${x.reference} +${x.extra}`;
  console.log(`\nScores against the reference (${ref.status}). matched/reference +extra:`);
  console.log(
    "source                 calls  phones      names       streets     labels  right  s/audio min",
  );
  for (const r of rows) {
    console.log(
      [
        r.source.padEnd(22),
        String(r.calls).padStart(5),
        t(r.phones).padEnd(11),
        t(r.names).padEnd(11),
        t(r.streets).padEnd(11),
        String(r.labelsPresent).padStart(6),
        `${r.labelsRight}/${r.labelsChecked}`.padStart(6),
        r.secondsPerAudioMinute === null ? "-" : r.secondsPerAudioMinute.toFixed(1),
      ].join(" "),
    );
  }
  for (const r of rows) {
    if (r.usage && Object.keys(r.usage).length) {
      console.log(`${r.source} usage the gateway reported: ${JSON.stringify(r.usage)}`);
    }
  }
  const failed = arms.map((a) => [a, errorsOf(a)]).filter(([, n]) => n);
  for (const [arm, n] of failed)
    console.log(`${arm}: ${n} recording(s) failed; see ${arm}/*.error.json.`);
  console.log(
    "Credits per arm come from Lovable's More > AI dashboard (credits per request, by model).",
  );
}

// --- Reading what the steps left -----------------------------------------------------------------

function chosen() {
  if (!existsSync(file("calls.json"))) fail("No recordings chosen yet; run the pick step.");
  return readJson(file("calls.json"));
}

// Each source's texts by call ID: the arms' answers and Qwen's .txt without its timestamps.
function allTexts() {
  const ids = chosen().map((c) => c.callId);
  const texts = {};
  for (const arm of ARMS) {
    const perCall = {};
    for (const id of ids) {
      const path = file(arm, `${id}.json`);
      if (existsSync(path)) perCall[id] = readJson(path).text;
    }
    if (Object.keys(perCall).length) texts[arm] = perCall;
  }
  const qwen = {};
  for (const id of ids) {
    const path = file("qwen", `${id}.txt`);
    if (existsSync(path)) qwen[id] = readFileSync(path, "utf8").replace(/^\[[\d:.]+\]\s*/gm, "");
  }
  if (Object.keys(qwen).length) texts["qwen3-asr-1.7b (local)"] = qwen;
  return texts;
}

// Time per audio minute: the function's own time for an arm (its round trip is in each file
// too), Qwen's per-recording time without the model load, and the gateway's usage summed.
function timingOf(source, ids) {
  let seconds = 0;
  let audio = 0;
  const usages = [];
  for (const id of ids) {
    if (ARMS.includes(source)) {
      const answer = readJson(file(source, `${id}.json`));
      seconds += answer.elapsedMs / 1000;
      audio += answer.audioSeconds ?? 0;
      usages.push(...(answer.usage ?? []));
    } else {
      const meta = file("qwen", `${id}.meta.json`);
      if (!existsSync(meta)) continue;
      const m = readJson(meta);
      seconds += m.elapsed_seconds;
      audio += m.audio_seconds;
    }
  }
  return {
    audioMinutes: audio / 60,
    secondsPerAudioMinute: audio ? seconds / (audio / 60) : null,
    usage: usages.length ? sumUsage(usages) : null,
  };
}

function errorsOf(arm) {
  if (!existsSync(file(arm))) return 0;
  return readdirSync(file(arm)).filter(
    (f) => f.endsWith(".error.json") && !existsSync(file(arm, f.replace(".error.json", ".json"))),
  ).length;
}

// How many run_batch.py processes are running on this machine.
function runningBatches() {
  const list =
    platform() === "win32"
      ? spawnSync(
          "powershell.exe",
          [
            "-NoProfile",
            "-Command",
            // Python processes only: this PowerShell's own command line names run_batch.py too.
            "Get-CimInstance Win32_Process -Filter \"Name like 'python%'\" | " +
              "Where-Object { $_.CommandLine -like '*run_batch.py*' } | ForEach-Object { $_.ProcessId }",
          ],
          { encoding: "utf8" },
        )
      : spawnSync("ps", ["-eo", "pid,args"], { encoding: "utf8" });
  if (list.status !== 0)
    fail("local: couldn't list the running processes to check for another run_batch.py.");
  const lines = list.stdout.split(/\r?\n/).filter((l) => l.trim());
  return platform() === "win32"
    ? lines.length
    : lines.filter((l) => /python\S*\s.*run_batch\.py/.test(l)).length;
}

// --- Signing in and reading the app's tables -----------------------------------------------------

async function signIn() {
  if (session) return session;
  const env = { ...readEnv(".env"), ...readEnv(".env.local") };
  const url = env["VITE_SUPABASE_URL"];
  const key = env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) fail(".env needs VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY");
  let token = process.env.LEADS_ACCESS_TOKEN;
  let client = null;
  if (!token) {
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const email = await ask("The app's sign-in email: ");
    const password = await ask("Password (hidden): ", { hidden: true });
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) fail(`Couldn't sign in: ${error.message}`);
    token = data.session.access_token;
  }
  const headers = { apikey: key, authorization: `Bearer ${token}` };
  session = {
    url,
    headers,
    signOut: () => client?.auth.signOut(),
    // Every row of a table a page at a time.
    rows: async (table, query) => {
      const all = [];
      for (let from = 0; ; from += 1000) {
        const response = await fetch(`${url}/rest/v1/${table}?${query}&limit=1000&offset=${from}`, {
          headers,
        });
        if (!response.ok)
          fail(`${table} couldn't be read: HTTP ${response.status} ${await response.text()}`);
        const page = await response.json();
        all.push(...page);
        if (page.length < 1000) return all;
      }
    },
  };
  return session;
}

function readEnv(path) {
  try {
    return Object.fromEntries(
      readFileSync(path, "utf8")
        .split(/\r?\n/)
        .map((line) => line.match(/^\s*([A-Z_]+)\s*=\s*"?([^"]*)"?\s*$/))
        .filter(Boolean)
        .map((m) => [m[1], m[2]]),
    );
  } catch {
    return {};
  }
}

// A prompt whose answer isn't echoed when `hidden`.
function ask(question, { hidden = false } = {}) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) {
    rl._writeToOutput = (text) => {
      if (text.includes(question)) rl.output.write(text);
    };
  }
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer.trim());
    }),
  );
}

function sum(values) {
  return values.reduce((a, b) => a + b, 0);
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
