// No address that plays the copy is handed out, so removing someone from staff ends their access.
import { useMutation } from "@tanstack/react-query";
import { ExternalLink, Play } from "lucide-react";
import { useCallback, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { errorMessage, useRecordings } from "@/hooks/use-routing";
import { recordingAudio } from "@/lib/callsling";
import type { Message } from "@/lib/messages";

export function CallRecording({ call }: { call: Message }) {
  const callId = call.key.startsWith("call:") ? call.key.slice("call:".length) : null;
  const recordings = useRecordings();
  const recording = callId !== null && callId !== "" ? recordings.data?.get(callId) : undefined;
  const kept = (recording?.stored_at ?? "") !== "" ? callId : null;
  const audio = useMutation({ mutationFn: (id: string) => recordingAudio(id) });

  const { reset } = audio;
  useEffect(() => {
    reset();
  }, [kept, reset]);

  if (kept !== null && !audio.error) {
    if (audio.data) return <RecordingPlayer audio={audio.data} />;
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={audio.isPending}
        onClick={() => {
          audio.mutate(kept);
        }}
        className="mt-2"
      >
        <Play className="size-3.5" aria-hidden />
        {audio.isPending ? "Loading the recording…" : "Play recording"}
      </Button>
    );
  }

  if (call.recordingUrl === null || call.recordingUrl === "")
    return audio.error ? (
      <p className="mt-2 text-xs text-rose-700">
        The app's copy couldn't be loaded: {errorMessage(audio.error)}
      </p>
    ) : null;
  return (
    <div className="mt-2 space-y-1">
      <a
        href={call.recordingUrl}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-700 hover:underline"
      >
        Open recording in CallSling <ExternalLink className="size-3.5" aria-hidden />
      </a>
      {audio.error ? (
        <p className="text-xs text-rose-700">
          The app's copy couldn't be loaded: {errorMessage(audio.error)}
        </p>
      ) : (recording?.gone_at ?? "") !== "" ? (
        <p className="text-xs text-zinc-500">CallSling no longer has this recording.</p>
      ) : recording !== undefined &&
        recording.last_error !== null &&
        recording.last_error !== "" ? (
        <p className="text-xs text-amber-700">
          Not copied into the app yet: {recording.last_error} Tried {tries(recording.attempts)}; the
          app tries again later.
        </p>
      ) : recording ? (
        <p className="text-xs text-zinc-500">Being copied into the app.</p>
      ) : null}
    </div>
  );
}

// The player owns the object URL it plays: each one made is revoked when the recording changes
// or the player goes. A recording has no captions to offer, so its captions track is empty.
function RecordingPlayer({ audio }: { audio: Blob }) {
  const play = useCallback(
    (player: HTMLAudioElement) => {
      const url = URL.createObjectURL(audio);
      player.src = url;
      return () => {
        URL.revokeObjectURL(url);
      };
    },
    [audio],
  );
  return (
    <audio ref={play} controls autoPlay aria-label="Recording of the call" className="mt-2 w-full">
      <track kind="captions" />
    </audio>
  );
}

function tries(attempts: number): string {
  return attempts === 1 ? "once" : attempts === 2 ? "twice" : `${String(attempts)} times`;
}
