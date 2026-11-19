// A call's recording in the Lead (#71): the app's own copy, played with a seek bar, once the
// download step has kept it. Until then the slot keeps CallSling's link, and says why the copy
// isn't there yet, or that CallSling no longer has it (#99).
import { ExternalLink } from "lucide-react";
import { errorMessage, useRecordingAddress, useRecordings } from "@/hooks/use-routing";
import type { Message } from "@/lib/messages";

export function CallRecording({ call }: { call: Message }) {
  const callId = call.key.startsWith("call:") ? call.key.slice("call:".length) : null;
  const recordings = useRecordings();
  const recording = callId ? recordings.data?.get(callId) : undefined;
  const kept = recording?.stored_at ? callId : null;
  const address = useRecordingAddress(kept);

  if (kept) {
    if (address.data) {
      return (
        // The app's copy, unchanged from CallSling's. No captions: transcripts show in From the calls (#233).
        <audio
          controls
          preload="metadata"
          src={address.data}
          aria-label="Recording of the call"
          className="mt-2 w-full"
        />
      );
    }
    if (address.isPending)
      return <p className="mt-2 text-xs text-zinc-500">Loading the recording…</p>;
  }

  if (!call.recordingUrl) return null;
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
      {address.error ? (
        <p className="text-xs text-rose-700">
          The app's copy couldn't be loaded: {errorMessage(address.error)}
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

function tries(attempts: number): string {
  return attempts === 1 ? "once" : attempts === 2 ? "twice" : `${attempts} times`;
}
