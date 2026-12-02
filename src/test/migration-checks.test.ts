// @vitest-environment node
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function temp() {
  const dir = mkdtempSync(path.join(tmpdir(), "migration-checks-"));
  temps.push(dir);
  return dir;
}

function run(script: string, args: string[], cwd: string) {
  return new Promise<{ code: number | null; output: string }>((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, "scripts", script), ...args], { cwd });
    let output = "";
    const read = (chunk: Buffer) => {
      output += chunk.toString();
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("close", (code) => {
      resolve({ code, output });
    });
  });
}

describe("check-live-schema", () => {
  type Answer = { status: number; contentType: string; body: string };
  let answers: Record<string, Answer> = {};
  let api: Server;
  let url: string;

  const missing: Answer = {
    status: 404,
    contentType: "application/json",
    body: '{"code":"PGRST205","details":null,"hint":null,"message":"Could not find the table"}',
  };
  // As the live database answers the publishable key on a table anon is granted nothing on.
  const denied = (table: string): Answer => ({
    status: 401,
    contentType: "application/json",
    body: JSON.stringify({ code: "42501", message: `permission denied for table ${table}` }),
  });
  const empty: Answer = { status: 200, contentType: "application/json", body: "[]" };

  beforeAll(async () => {
    api = createServer((request, response) => {
      const table = new URL(request.url ?? "/", "http://x").pathname.replace("/rest/v1/", "");
      const answer = answers[table] ?? missing;
      response.writeHead(answer.status, { "content-type": answer.contentType });
      response.end(answer.body);
    });
    await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
    const address = api.address();
    if (address === null || typeof address === "string")
      throw new Error(`The stand-in API isn't on a port: ${String(address)}`);
    url = `http://127.0.0.1:${String(address.port)}`;
  });

  afterAll(async () => {
    api.closeAllConnections();
    await new Promise((resolve) => api.close(resolve));
  });

  function project() {
    const dir = temp();
    writeFileSync(
      path.join(dir, ".env"),
      `VITE_SUPABASE_URL="${url}"\nVITE_SUPABASE_PUBLISHABLE_KEY="publishable-key"\n`,
    );
    mkdirSync(path.join(dir, "supabase/migrations"), { recursive: true });
    writeFileSync(
      path.join(dir, "supabase/migrations/20260101000000_tables.sql"),
      "create table public.alpha (id int);\ncreate table public.beta (id int);\n",
    );
    return dir;
  }

  it("passes when every table answers a list or anon's permission error", async () => {
    answers = { alpha: empty, beta: denied("beta") };
    const { code, output } = await run("check-live-schema.mjs", [], project());

    expect(output).toContain("all 2 tables are live");
    expect(code).toBe(0);
  });

  it("asks only for the tables the migrations leave, in the order they were first made", async () => {
    const dir = project();
    const migration = (name: string, sql: string) => {
      writeFileSync(path.join(dir, "supabase/migrations", name), sql);
    };
    migration(
      "20260102000000_more.sql",
      "CREATE TABLE IF NOT EXISTS public.gamma (id int);\ncreate table public.delta (id int);\n" +
        "drop table public.beta;\ndrop table if exists public.delta;\n" +
        "create table public.epsilon (id int);\ndrop table public.epsilon;\n",
    );
    migration("20260103000000_again.sql", "create table public.delta (id int);\n");
    answers = { alpha: empty, gamma: empty, delta: denied("delta") };
    const { code, output } = await run("check-live-schema.mjs", [], dir);

    expect(output).toContain("all 3 tables are live (alpha, gamma, delta)");
    expect(code).toBe(0);
  });

  it("names a table the database doesn't have", async () => {
    answers = { alpha: empty };
    const { code, output } = await run("check-live-schema.mjs", [], project());

    expect(output).toContain("not on the live database yet: beta");
    expect(code).toBe(1);
  });

  it("fails on an invalid key, showing what came back", async () => {
    const invalidKey: Answer = {
      status: 401,
      contentType: "application/json",
      body: '{"message":"Invalid API key","hint":"Double check your Supabase `anon` or `service_role` API key."}',
    };
    answers = { alpha: invalidKey, beta: invalidKey };
    const { code, output } = await run("check-live-schema.mjs", [], project());

    expect(output).not.toContain("are live");
    expect(output).toMatch(/alpha.*HTTP 401.*Invalid API key/);
    expect(output).toMatch(/beta.*HTTP 401.*Invalid API key/);
    expect(code).toBe(1);
  });

  it("fails on an HTML error page, showing what came back", async () => {
    answers = {
      alpha: empty,
      beta: { status: 503, contentType: "text/html", body: "<html>Service Unavailable</html>" },
    };
    const { code, output } = await run("check-live-schema.mjs", [], project());

    expect(output).not.toContain("are live");
    expect(output).toMatch(/beta.*HTTP 503.*Service Unavailable/);
    expect(output).not.toMatch(/alpha.*HTTP/);
    expect(code).toBe(1);
  });

  it("doesn't take another table's permission error as proof", async () => {
    answers = { alpha: empty, beta: denied("gamma") };
    const { code, output } = await run("check-live-schema.mjs", [], project());

    expect(output).toMatch(/beta.*HTTP 401/);
    expect(code).toBe(1);
  });
});

// Each test is its own check-migrations process, which applies every migration to a new database,
// so they run at once. Each removes its own folder, as another test's afterEach would run mid-way.
describe.concurrent("check-migrations", () => {
  async function check(probe?: string) {
    const dir = mkdtempSync(path.join(tmpdir(), "migration-checks-"));
    try {
      cpSync(path.join(ROOT, "supabase/migrations"), dir, { recursive: true });
      if (probe !== undefined) writeFileSync(path.join(dir, "99999999999999_probe.sql"), probe);
      return await run("check-migrations.ts", [dir], ROOT);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it("passes the repo's migrations", async () => {
    const { code, output } = await check();

    expect(output).toContain("every rule holds");
    expect(code).toBe(0);
  }, 60_000);

  it("fails when a trigger quietly drops CallSling deliveries", async () => {
    const { code, output } = await check(`
      create function public.drop_delivery() returns trigger language plpgsql as $$
      begin return null; end $$;
      create trigger drop_delivery before insert on public.callsling_deliveries
        for each row execute function public.drop_delivery();`);

    expect(output).toContain("a delivery with a call wasn't stored");
    expect(output).toContain("a delivery with no payload wasn't stored");
    expect(code).toBe(1);
  }, 60_000);

  it("fails when a trigger quietly drops CallSling API rows the function still counts", async () => {
    const { code, output } = await check(`
      create function public.drop_api_row() returns trigger language plpgsql as $$
      begin return null; end $$;
      create trigger drop_api_row before insert on public.callsling_api_rows
        for each row execute function public.drop_api_row();`);

    expect(output).toContain("store_callsling_api_rows reported 6 row(s) stored, but 0 were");
    expect(code).toBe(1);
  }, 60_000);

  it("fails when anon is granted a table through PUBLIC", async () => {
    const { code, output } = await check("grant select on public.callsling_deliveries to public;");

    expect(output).toContain("anon can SELECT public.callsling_deliveries");
    expect(code).toBe(1);
  }, 60_000);

  it.each([
    ["a view", "create view public.exposed as select name from public.clients"],
    ["a materialized view", "create materialized view public.exposed as select 1 as id"],
    ["a partitioned table", "create table public.exposed (id int) partition by range (id)"],
    [
      "a foreign table",
      `create foreign data wrapper probe_fdw;
       create server probe_server foreign data wrapper probe_fdw;
       create foreign table public.exposed (id int) server probe_server`,
    ],
  ])(
    "fails when anon is granted %s",
    async (_, create) => {
      const { code, output } = await check(`${create};
      revoke all on public.exposed from public, anon, authenticated;
      grant select on public.exposed to anon;`);

      expect(output).toContain("anon can SELECT public.exposed");
      expect(code).toBe(1);
    },
    60_000,
  );

  it("fails when anon is granted a column through PUBLIC", async () => {
    const { code, output } = await check("grant select (id) on public.clients to public;");

    expect(output).toContain("anon can SELECT a column of public.clients");
    expect(code).toBe(1);
  }, 60_000);

  it("fails when a table lets any signed-in account through", async () => {
    const { code, output } = await check(`
      create table public.open_to_all (id int);
      alter table public.open_to_all enable row level security;
      revoke all on public.open_to_all from public, anon, authenticated;
      grant select on public.open_to_all to authenticated;
      create policy "Signed-in users read" on public.open_to_all
        for select to authenticated using (true);
      insert into public.open_to_all values (1);`);

    expect(output).toContain(
      "public.open_to_all lets any signed-in account through: it has no restrictive is_staff() policy",
    );
    expect(output).toContain(
      "an account not on the staff list reads 1 of public.open_to_all's 1 rows",
    );
    expect(code).toBe(1);
  }, 60_000);

  it("fails when a function the browser may call skips row-level security unchecked", async () => {
    const { code, output } = await check(`
      create function public.client_names() returns setof text
        language sql stable security definer set search_path = ''
        as $$ select name from public.clients $$;
      revoke all on function public.client_names() from public, anon;
      grant execute on function public.client_names() to authenticated;`);

    expect(output).toContain(
      "public.client_names() runs as its owner and the browser may call it, but isn't checked for staff",
    );
    expect(code).toBe(1);
  }, 60_000);

  it("fails when a view the browser reads skips row-level security", async () => {
    const { code, output } = await check(`
      create view public.client_names as select name from public.clients;
      revoke all on public.client_names from public, anon, authenticated;
      grant select on public.client_names to authenticated;`);

    expect(output).toMatch(/an account not on the staff list reads \d+ of public\.client_names'/);
    expect(code).toBe(1);
  }, 60_000);

  // A row's schema that names fewer columns than the query returns would hide the new one.
  it("fails when a function returns a column the check doesn't read", async () => {
    const { code, output } = await check(`
      drop function public.add_staff(text, text);
      create function public.add_staff(person_email text, added_by text)
      returns table (staff_user uuid, added boolean, confirmed boolean, note text)
      language sql volatile security definer set search_path = '' as $$
        select u.id, true, u.email_confirmed_at is not null, 'extra' from auth.users u
          where lower(u.email) = lower(btrim(person_email)) $$;`);

    expect(output).toContain(
      "returned columns (added, confirmed, note, staff_user), its schema read (added, confirmed, staff_user)",
    );
    expect(code).toBe(1);
  }, 60_000);

  it("fails when the staff check lets anyone through", async () => {
    const { code, output } = await check(`
      create or replace function public.is_staff() returns boolean
        language sql stable security definer set search_path = '' as $$ select true $$;`);

    expect(output).toContain("is_staff() says an account not on the staff list is staff");
    expect(output).toMatch(/an account not on the staff list reads \d+ of public\.clients'/);
    expect(output).toContain("an account not on the staff list can call public.jobs_crm_key_set");
    expect(code).toBe(1);
  }, 60_000);
});
