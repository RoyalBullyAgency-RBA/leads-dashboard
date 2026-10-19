// The temporary CallSling Call Reports import (#40, #42): a signed-in user posts
// { fileName, csv }, and gets back what the import did. The rules are in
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
    webhookCallIds: async () => {
      const rows = await allPages<{ call_id: string | null }>((from, to) =>
        db
          .from("callsling_deliveries")
          .select("call_id:payload->call->>call_id")
          .order("id")
          .range(from, to)
          .returns<{ call_id: string | null }[]>(),
      );
      return rows.flatMap((r) => (r.call_id ? [r.call_id] : []));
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
  });

  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(cors)) headers.set(name, value);
  return new Response(response.body, { status: response.status, headers });
});
