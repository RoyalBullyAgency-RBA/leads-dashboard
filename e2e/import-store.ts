// The callsling-import function for the browser tests: the real handler over an in-memory store,
// whose uploads and removals also land in the fake tables the pages read, as the database would
// hold them. The fake session's token is "fake".
import { handleCallSlingImport } from "../supabase/functions/_shared/callsling-import";
import { callRow, memoryImportStore } from "../src/test/fixtures/call-reports";
import { fakeCall, fakeDelivery, type FakeBackend, type FakeImport } from "./fake-backend";

// The outbound test call of 2026-10-17 as the webhook delivered it, with made-up numbers.
export const webhookTestCall = fakeDelivery(
  "webhook-test-call",
  {
    ...fakeCall(43335931, ["RoyalBully Agency", 36147], ["RoyalBully Agency", 13074392], {
      direction: "Outbound",
      call_duration: null,
      caller_phone_number: "+15550100148",
      tracking_phone_number: "+15550100802",
      recording_url: "https://callsling.com/recording-43335931",
    }),
    timestamp: 1792254678,
  },
  "2026-10-17T16:31:19Z",
);

// The same call as a row of the export.
export const testCallRow = callRow(43335931, {
  Company: "RoyalBully Agency",
  "Caller Number": "(555) 010-0148",
  "Tracking Number": "(555) 010-0802",
  "Call Status": "completed",
  Duration: "",
});

// An import already in the tables, with no counts.
export function storedImport(id: string, removedAt: string | null = null): FakeImport {
  return {
    id,
    uploaded_at: "2026-10-19T12:00:00Z",
    uploaded_by_email: "stefan@example.com",
    file_name: `${id}.csv`,
    summary: { rowsRead: 0, companies: [], unreadable: [] },
    removed_at: removedAt,
    removed_by_email: removedAt ? "stefan@example.com" : null,
  };
}

// The webhook's calls are the fake deliveries table's, as the function reads them from the database.
export function importsInto(backend: FakeBackend) {
  const store = memoryImportStore({
    tokens: { fake: { id: "00000000-0000-4000-8000-000000000001", email: "stefan@example.com" } },
  });
  store.deps.webhookPayloads = async () =>
    backend.tables.callsling_deliveries.map((delivery) => delivery.payload);
  const { save, remove } = store.deps;
  store.deps.save = async (upload) => {
    const id = await save(upload);
    const saved = store.imports.find((i) => i.id === id)!;
    backend.tables.callsling_imports.push({
      id,
      uploaded_at: saved.uploadedAt,
      uploaded_by_email: upload.uploadedBy.email,
      file_name: upload.fileName,
      summary: upload.summary,
      removed_at: null,
      removed_by_email: null,
    });
    backend.tables.callsling_import_rows.push(
      ...upload.rows.map((row) => ({
        import_id: id,
        line: row.line,
        call_id: row.callId,
        called_at: row.calledAt,
        row: row.row,
      })),
    );
    return id;
  };
  store.deps.remove = async (importId, by) => {
    const removal = await remove(importId, by);
    const stored = backend.tables.callsling_imports.find((i) => i.id === importId);
    if (removal && stored) {
      stored.removed_at = removal.removedAt;
      stored.removed_by_email = removal.removedBy.email;
    }
    return removal;
  };
  backend.functions["callsling-import"] = (request) => handleCallSlingImport(request, store.deps);
  return store;
}
