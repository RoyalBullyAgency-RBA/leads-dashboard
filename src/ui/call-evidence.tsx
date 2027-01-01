import { businessSide, readable, type Turn } from "@/lib/transcript";
import { useId, useEffect, useRef, useState, type RefObject } from "react";
import { ActionButton } from "@/ui/action";
import type { contactHistory } from "@/functions/leads";

type Call = NonNullable<Awaited<ReturnType<typeof contactHistory>>>[number];
type Active = RefObject<HTMLAudioElement | null>;

export function CallEvidence({
  event,
  workspace,
  active,
}: {
  event: Call;
  workspace: string;
  active: Active;
}) {
  const description = useId();
  const [open, setOpen] = useState(false);
  const incoming = /^(incoming|inbound)$/i.test(event.direction ?? "");
  const outgoing = /^(outgoing|outbound)$/i.test(event.direction ?? "");

  const url = "/media/" + workspace + "/" + encodeURIComponent(event.event_id.slice(5));
  const transcript =
    event.turns
      ?.map(({ speaker, text }) => (speaker || "Unknown speaker") + ": " + text)
      .join("\n") ?? "";
  const segments = event.segments?.length ? event.segments : null;
  const lines: Turn[] = segments
    ? readable(
        segments,
        event.passage ?? undefined,
        segments.map((s) => s.group ?? -1),
      )
    : (event.turns ?? []).map(({ speaker, text, start, end }): Turn => {
        const contact =
          speaker === "customer" ||
          (speaker === "caller" && incoming) ||
          (speaker === "callee" && outgoing);
        const business =
          speaker === "staff" ||
          speaker === "agent" ||
          (speaker === "caller" && outgoing) ||
          (speaker === "callee" && incoming);
        return {
          text,
          ...(start !== undefined ? { start } : {}),
          ...(end !== undefined ? { end } : {}),
          ...(business ? { role: "Business" } : contact ? { role: "Contact" } : {}),
          evidence:
            event.classified && (speaker === "customer" || (speaker === "caller" && incoming)),
        };
      });
  const ref = useRef<HTMLAudioElement>(null);
  const [state, setState] = useState<"paused" | "loading" | "playing" | "failed">("paused");
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const captions = useRef<HTMLTrackElement>(null);
  // Some calls lack timestamps. Keep a complete
  // text alternative available even before playback.
  useEffect(() => {
    const element = captions.current;
    if (!element || !transcript || !Number.isFinite(duration) || duration <= 0) return;
    const two = (n: number) => String(n).padStart(2, "0");
    const seconds = Math.floor(duration);
    const end = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
      .map(two)
      .join(":");
    const ms = String(Math.floor(duration * 1000) % 1000).padStart(3, "0");
    const text = transcript
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replace(/\r?\n+/g, "\n");
    const vtt = `WEBVTT\n\n00:00:00.000 --> ${end}.${ms}\n${text}\n`;
    const source = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
    element.src = source;
    element.track.mode = "hidden";
    return () => {
      element.track.mode = "disabled";
      element.removeAttribute("src");
      URL.revokeObjectURL(source);
    };
  }, [duration, transcript]);
  const [rate, setRate] = useState(1);
  const playing = state === "loading" || state === "playing";
  useEffect(() => {
    const audio = ref.current;
    return () => {
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
        if (active.current === audio) active.current = null;
      }
    };
  }, [active]);
  function toggle(from?: number) {
    const audio = ref.current;
    if (!audio) return;
    if (playing && from === undefined) {
      audio.pause();
      return;
    }
    if (active.current !== audio) active.current?.pause();
    active.current = audio;
    if (!audio.src || audio.error) audio.src = url;
    if (from !== undefined) audio.currentTime = from;
    audio.playbackRate = rate;
    setState("loading");
    void audio.play().catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === "AbortError")) setState("failed");
    });
  }
  const current = playing
    ? lines.reduce(
        (last, l, index) =>
          l.start !== undefined && l.start <= time && (l.end ?? Infinity) > time ? index : last,
        -1,
      )
    : -1;
  const rightVoice = businessSide(lines);
  return (
    <>
      {event.recording === "saved" ? (
        <>
          <audio
            ref={ref}
            aria-describedby={description}
            preload="none"
            onPlaying={() => setState("playing")}
            onPause={(event) => setState(event.currentTarget.error ? "failed" : "paused")}
            onError={() => setState("failed")}
            onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
          >
            <track
              kind="captions"
              ref={captions}
              label={transcript ? "Full transcript (untimed)" : "Transcript unavailable"}
            />
          </audio>
          <div className="mt-2 flex items-center gap-2 text-xs">
            <ActionButton
              type="button"
              onClick={() => toggle()}
              aria-describedby={description}
              className="rounded-full bg-teal-800 px-3 py-2 text-white"
            >
              {playing ? "Pause" : "Play"}
            </ActionButton>
            <input
              type="range"
              aria-label="Seek"
              className="min-w-0 flex-1 accent-teal-600"
              min={0}
              max={duration}
              step="any"
              disabled={!duration}
              value={time}
              onChange={(e) => {
                if (ref.current) ref.current.currentTime = e.target.valueAsNumber;
              }}
            />
            <span>
              {elapsed(time)} / {elapsed(duration)}
            </span>
            <ActionButton
              type="button"
              className="p-1"
              onClick={() => {
                const next = rate === 2 ? 1 : rate + 0.5;
                if (ref.current) ref.current.playbackRate = next;
                setRate(next);
              }}
            >
              {rate}×
            </ActionButton>
          </div>
          {state === "loading" && <p role="status">Loading recording…</p>}
          {state === "failed" && (
            <p role="alert">Recording unavailable. Press Play to try again.</p>
          )}
        </>
      ) : event.recording ? (
        <p className="text-xs">
          {event.recording === "gone" ? "Recording unavailable" : "Recording pending"}
        </p>
      ) : null}
      {event.recording === "saved" && (
        <p id={description} className={event.turns?.length ? "sr-only" : "text-xs"}>
          {event.turns?.length ? "Transcript available below the player" : "Transcript unavailable"}
        </p>
      )}
      {!!event.turns?.length && (
        <div className="mt-2 border-t pt-2">
          <ActionButton
            type="button"
            aria-expanded={open}
            className="text-sm font-medium underline"
            onClick={() => setOpen(!open)}
          >
            Transcript
          </ActionButton>
          {open && (
            <div role="group" className="mt-3 space-y-2.5" aria-label="Call transcript">
              <p className="text-xs leading-5 text-muted-foreground">
                {segments && "Speakers are estimated. "}
                {event.recording === "saved" &&
                  lines.some((l) => l.start !== undefined) &&
                  "Select a time to listen."}
              </p>
              {lines.map((l, i) => {
                const seconds = Math.floor(l.start ?? 0);
                const time = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
                const label = l.role ?? (l.voice ? "Speaker " + l.voice : "Unclear speaker");
                const right = l.role === "Business" || (!l.role && l.voice === rightVoice);
                const neutral = l.role === "Automated" || (!l.role && !l.voice);
                return (
                  <div
                    key={i}
                    data-speaker={label}
                    aria-current={current === i ? "true" : undefined}
                    className={
                      "w-fit max-w-[88%] rounded-2xl px-3 py-2 text-sm transition-shadow " +
                      (neutral
                        ? "mx-auto border border-dashed bg-background/50"
                        : right
                          ? "ml-auto rounded-br-sm bg-teal-700 text-white"
                          : "rounded-bl-sm bg-muted text-foreground") +
                      (current === i
                        ? " ring-2 ring-sky-400 ring-offset-2 ring-offset-card"
                        : l.evidence
                          ? " ring-1 ring-teal-500"
                          : "")
                    }
                  >
                    <div className="mb-0.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                      <strong className="font-semibold">{label}</strong>
                      {event.recording === "saved" && l.start !== undefined && (
                        <ActionButton
                          className="min-h-6 rounded px-0.5 py-1 font-medium tabular-nums underline-offset-2 hover:underline focus-visible:outline-2"
                          aria-label={"Play from " + time}
                          onClick={() => toggle(l.start)}
                        >
                          {time}
                        </ActionButton>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap leading-6 [overflow-wrap:anywhere]">
                      {l.text}
                    </p>
                    {l.evidence && <p className="mt-1 text-xs font-medium">Evidence</p>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}{" "}
    </>
  );
}
function elapsed(time: number) {
  return Math.floor(time / 60) + ":" + String(Math.floor(time % 60)).padStart(2, "0");
}
