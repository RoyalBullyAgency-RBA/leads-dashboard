import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import type { Database } from "@/database.types";
import { local, newUser } from "../support/database";

function service() {
  const { url, secretKey } = local();
  return createClient<Database>(url, secretKey, { auth: { persistSession: false } });
}

it("removal stops new requests through a previously signed recording URL", async () => {
  const db = service();
  const owner = await newUser();
  const member = await newUser();
  await db
    .from("teammates")
    .insert([
      { user_id: owner.id, name: "River", role: "owner" },
      { user_id: member.id, name: "Lee", role: "member" },
    ])
    .throwOnError();
  const bucket = "callsling-recordings";
  await db.storage.createBucket(bucket, { public: false });
  const path = member.id + ".bin";
  const bytes = new Uint8Array([1, 2, 3]);
  const uploaded = await db.storage.from(bucket).upload(path, bytes);
  expect(uploaded.error).toBeNull();
  const link = await member.db.storage.from(bucket).createSignedUrl(path, 3600);
  expect(link.data).toBeNull();
  const batch = await member.db.storage.from(bucket).createSignedUrls([path], 3600);
  expect(batch.data?.some((item) => item.signedUrl)).toBeFalsy();
  const { url, publishableKey } = local();
  const range = () =>
    fetch(url + "/storage/v1/object/authenticated/" + bucket + "/" + path, {
      headers: {
        apikey: publishableKey,
        Authorization: "Bearer " + member.token,
        Range: "bytes=1-2",
      },
    });
  const playback = await range();
  expect(playback.status).toBe(206);
  expect(new Uint8Array(await playback.arrayBuffer())).toEqual(bytes.slice(1));
  await owner.db.rpc("remove_teammate", { teammate: member.id }).throwOnError();
  expect((await member.db.rpc("is_staff")).data).toBe(false);
  expect((await range()).ok).toBe(false);
});
