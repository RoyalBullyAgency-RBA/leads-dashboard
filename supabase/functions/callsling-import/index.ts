// The temporary CallSling Call Reports import (#40, #42): a signed-in user posts
// { fileName, csv }, and gets back what the import did; or posts { remove: <import ID> } to remove
// an import (#44). The rules are in
// ../_shared/callsling-import.ts; this only wires them to the database with the service role.
// Signed-in users only: the gateway's JWT check also passes the project's public key, so the
// handler checks for a real user itself.
import { createClient } from "npm:@supabase/supabase-js@2";
import { handleCallSlingImport, type ImportedVersion } from "../_shared/callsling-import.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};

// The API returns at most 1000 rows per request, and one export is 1,626.
const PAGE = 1000;

async function allPages<T>(
  read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await read(from, from + PAGE - 1);
    if (error) throw error;
    all.push(...(data ?? []));
    if ((data ?? []).length < PAGE) return all;
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });

  const response = await handleCallSlingImport(request, {
    signedInUser: async (token) => {
      const { data } = await db.auth.getUser(token);
      return data.user ? { id: data.user.id, email: data.user.email ?? null } : null;
    },
    companies: async () => {
      const { data, error } = await db.from("callsling_companies").select("campaign_name, company_name");
      if (error) throw error;
      return (data ?? []).map((c) => ({ campaignName: c.campaign_name, companyName: c.company_name }));
    },
    // Every row of the imports not removed.
    importedVersions: async () => {
      type Stored = {
        call_id: string;
        line: number;
        row: Record<string, string>;
        callsling_imports: { uploaded_at: string };
      };
      const rows = await allPages<Stored>((from, to) =>
        db
          .from("callsling_import_rows")
          .select("call_id, line, row, callsling_imports!inner(uploaded_at)")
          .is("callsling_imports.removed_at", null)
          .order("import_id")
          .order("line")
          .range(from, to)
          .returns<Stored[]>(),
      );
      return rows.map(
        (r): ImportedVersion => ({
          callId: r.call_id,
          line: r.line,
          row: r.row,
          uploadedAt: r.callsling_imports.uploaded_at,
        }),
      );
    },
    // Each delivery's `call`, which is all the handler reads of it: it counts a call as here from
    // the webhook only when the views can read that delivery as a call.
    webhookPayloads: async () => {
      const rows = await allPages<{ call: unknown }>((from, to) =>
        db
          .from("callsling_deliveries")
          .select("call:payload->call")
          .order("id")
          .range(from, to)
          .returns<{ call: unknown }[]>(),
      );
      return rows.map(({ call }) => ({ call }));
    },
    save: async (upload) => {
      const { data, error } = await db.rpc("record_callsling_import", {
        uploaded_by: upload.uploadedBy.id,
        uploaded_by_email: upload.uploadedBy.email,
        file_name: upload.fileName,
        file_text: upload.fileText,
        summary: upload.summary,
        rows: upload.rows.map((r) => ({
          line: r.line,
          call_id: r.callId,
          called_at: r.calledAt,
          row: r.row,
        })),
      });
      if (error) throw error;
      return data as string;
    },
    // A soft remove, through remove_callsling_import (#44): who and when are recorded, and an
    // import already removed keeps its first removal's.
    remove: async (importId, by) => {
      // Import IDs are UUIDs; anything else names no import.
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(importId)) return null;
      type Removed = {
        already: boolean;
        removed_at: string;
        removed_by: string;
        removed_by_email: string | null;
      };
      const { data, error } = await db.rpc("remove_callsling_import", {
        target_import: importId,
        remover: by.id,
        remover_email: by.email,
      });
      if (error) throw error;
      // The function returns a table: one row, or none for no such import.
      const removed = (data as Removed[] | null)?.[0];
      if (!removed) return null;
      return {
        already: removed.already,
        removedAt: removed.removed_at,
        removedBy: { id: removed.removed_by, email: removed.removed_by_email },
      };
    },
  });

  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(cors)) headers.set(name, value);
  return new Response(response.body, { status: response.status, headers });
});
