// PROTOTYPE, throwaway: an inline recording player with seek, for variant F. It plays made-up
// sample audio made in the browser, as long as the call (capped at a minute); real recordings
// need the app's own copy of each one (#39, Stefan, 2026-10-20), not CallSling's link, which asks
// for a CallSling sign-in.
import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function RecordingPlayer({ seconds }: { seconds: number }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const length = Math.max(1, Math.min(seconds, 60));

  useEffect(() => () => void (src && URL.revokeObjectURL(src)), [src]);

  const toggle = () => {
    if (!src) {
      setSrc(URL.createObjectURL(sampleWav(length)));
      setPlaying(true);
      return;
    }
    if (playing) audio.current?.pause();
    else void audio.current?.play();
  };

  return (
    <div className="flex items-center gap-3 rounded-lg bg-zinc-900 px-3 py-2 text-white">
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Pause recording" : "Play recording"}
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-zinc-900 hover:bg-zinc-200"
      >
        {playing ? <Pause className="size-4" /> : <Play className="ml-0.5 size-4" />}
      </button>
      <input
        type="range"
        min={0}
        max={length}
        step={0.1}
        value={at}
        aria-label="Seek"
        onChange={(e) => {
          const t = Number(e.target.value);
          setAt(t);
          if (audio.current) audio.current.currentTime = t;
        }}
        className="h-1 min-w-0 flex-1 accent-white"
      />
      <span className="w-20 shrink-0 text-right text-xs tabular-nums text-zinc-300">
        {clock(at)} / {clock(length)}
      </span>
      {src && (
        <audio
          ref={audio}
          src={src}
          autoPlay
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        />
      )}
    </div>
  );
}

function clock(s: number): string {
  const whole = Math.floor(s);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

// A quiet two-tone murmur as an 8 kHz, 8-bit mono WAV: stands in for a phone call.
function sampleWav(seconds: number): Blob {
  const rate = 8000;
  const n = Math.floor(seconds * rate);
  const buffer = new ArrayBuffer(44 + n);
  const view = new DataView(buffer);
  const write = (offset: number, text: string) =>
    [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  write(0, "RIFF");
  view.setUint32(4, 36 + n, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  write(36, "data");
  view.setUint32(40, n, true);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const speaking = Math.sin(t * 1.3) > -0.2 ? 1 : 0;
    const voice = Math.sin(2 * Math.PI * (180 + 40 * Math.sin(t * 3)) * t);
    view.setUint8(44 + i, 128 + Math.round(18 * speaking * voice));
  }
  return new Blob([buffer], { type: "audio/wav" });
}
