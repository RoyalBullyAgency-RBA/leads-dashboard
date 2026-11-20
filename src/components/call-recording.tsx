// A call's recording in the Lead (#71): the app's own copy, played with a seek bar, once the
// download step has kept it. Until then the slot keeps CallSling's link, and says why the copy
// isn't there yet, or that CallSling no longer has it (#99).
//
// The copy is read only when Play is pressed, as the signed-in user, and played from the browser's
// memory: no address that plays it is ever handed out, so removing someone from the staff list
// ends their access to recordings at once (#241, review 1 F2).
import { useMutation } from "@tanstack/react-query";
import { ExternalLink, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { errorMessage, useRecordings } from "@/hooks/use-routing";
import { recordingAudio } from "@/lib/callsling";
import type { Message } from "@/lib/messages";

export function CallRecording({ call }: { call: Message }) {
  const callId = call.key.startsWith("call:") ? call.key.slice("call:".length) : null;
  const recordings = useRecordings();
  const recording = callId ? recordings.data?.get(callId) : undefined;
  const kept = recording?.stored_at ? callId : null;
  const audio = useMutation({ mutationFn: (id: string) => recordingAudio(id) });
  const source = useObjectUrl(audio.data ?? null);

  // Another call shown in the same slot starts again from its Play button.
  const { reset } = audio;
  useEffect(() => reset(), [kept, reset]);

  if (kept && !audio.error) {
    if (source) {
      return (
        // The app's copy, unchanged from CallSling's. No captions: there's no transcript yet (#73).
        <audio
          controls
          autoPlay
          src={source}
          aria-label="Recording of the call"
          className="mt-2 w-full"
        />
      );
    }
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={audio.isPending}
        onClick={() => audio.mutate(kept)}
        className="mt-2"
      >
        <Play className="size-3.5" aria-hidden />
        {audio.isPending ? "Loading the recording…" : "Play recording"}
      </Button>
    );
  }

  if (!call.recordingUrl)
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
      ) : recording?.gone_at ? (
        <p className="text-xs text-zinc-500">CallSling no longer has this recording.</p>
      ) : recording?.last_error ? (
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

// An address in this page's memory for `blob`, let go when the blob changes or the slot goes.
function useObjectUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return setUrl(null);
    const made = URL.createObjectURL(blob);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [blob]);
  return url;
}

function tries(attempts: number): string {
  return attempts === 1 ? "once" : attempts === 2 ? "twice" : `${attempts} times`;
}
