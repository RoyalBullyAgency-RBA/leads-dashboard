import { serverEnv } from "../env";

export function storedAudio(
  token: string,
  call: string,
  range: string | null,
  signal: AbortSignal,
) {
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = serverEnv();
  return fetch(
    SUPABASE_URL +
      "/storage/v1/object/authenticated/callsling-recordings/" +
      encodeURIComponent(call),
    {
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: "Bearer " + token,
        ...(range ? { Range: range } : {}),
      },
      signal,
      redirect: "error",
    },
  );
}
