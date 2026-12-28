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
  return (
    <>
      {event.recording === "saved" ? (
        <Player
          url={"/media/" + workspace + "/" + encodeURIComponent(event.event_id.slice(5))}
          active={active}
          description={description}
          transcript={
            event.turns
              ?.map(({ speaker, text }) => (speaker || "Unknown speaker") + ": " + text)
              .join("\n") ?? ""
          }
        />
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
            <ol className="mt-2 space-y-2">
              {event.turns.map(({ speaker, text }, i) => {
                const evidence = speaker === "customer" || (speaker === "caller" && incoming);
                const staff =
                  speaker === "staff" ||
                  speaker === "agent" ||
                  (speaker === "caller" && outgoing) ||
                  (speaker === "callee" && incoming);
                return (
                  <li
                    key={i}
                    className={
                      "max-w-[85%] rounded-xl px-3 py-2 " +
                      (staff ? "ml-auto bg-teal-800 text-white" : "bg-card text-card-foreground")
                    }
                  >
                    <strong className="block text-xs">
                      {staff
                        ? "Staff"
                        : evidence || (speaker === "callee" && outgoing)
                          ? "Caller"
                          : "Unknown speaker"}
                      {event.classified && evidence && (
                        <mark className="ml-2 rounded px-1">Evidence</mark>
                      )}
                    </strong>
                    {text}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </>
  );
}

function elapsed(time: number) {
  return Math.floor(time / 60) + ":" + String(Math.floor(time % 60)).padStart(2, "0");
}

function Player({
  url,
  active,
  description,
  transcript,
}: {
  transcript: string;
  description: string;
  url: string;
  active: Active;
}) {
  const ref = useRef<HTMLAudioElement>(null);
  const [state, setState] = useState<"paused" | "loading" | "playing" | "failed">("paused");
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const captions = useRef<HTMLTrackElement>(null);
  // Calls contain ordered turns but no speech timestamps. Expose one
  // full-recording text alternative, also readable before playback above.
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
  function toggle() {
    const audio = ref.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      return;
    }
    if (active.current !== audio) active.current?.pause();
    active.current = audio;
    if (!audio.src || audio.error) audio.src = url;
    audio.playbackRate = rate;
    setState("loading");
    void audio.play().catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === "AbortError")) setState("failed");
    });
  }
  return (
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
          onClick={toggle}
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
      {state === "failed" && <p role="alert">Recording unavailable. Press Play to try again.</p>}
    </>
  );
}
