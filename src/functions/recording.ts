import { z } from "zod";
import { signedIn } from "@/server/session";
import { must } from "@/server/db";
import { storedAudio } from "@/server/services/storage";

export async function recording(request: Request, workspace: string, call: string) {
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Content-Type-Options": "nosniff",
  });
  const deny = (status: number) => new Response(null, { status, headers });
  if (!z.guid().safeParse(workspace).success || !/^[a-zA-Z0-9_-]+$/.test(call)) return deny(404);
  const range = request.headers.get("range");
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) return deny(416);
  const person = await signedIn();
  if (!person) return deny(401);
  if (!must(await person.db.rpc("can_play_call", { workspace, recording: call }))) return deny(404);
  const audio = await storedAudio(person.session.access_token, call, range, request.signal);
  if (!audio.ok) {
    await audio.body?.cancel();
    return deny(audio.status === 416 ? 416 : 404);
  }
  for (const name of ["accept-ranges", "content-length", "content-range"]) {
    const value = audio.headers.get(name);
    if (value) headers.set(name, value);
  }
  const type = audio.headers.get("content-type");
  headers.set("content-type", type?.startsWith("audio/") ? type : "application/octet-stream");
  return new Response(audio.body, { status: audio.status, headers });
}
