// @vitest-environment node
// The repo's own checks fail on what they guard (#146, from the review of #35): the live-schema
// check against a fake REST API, and the migration check with a probe migration added after the
// real ones. Each is run as CI runs it, as a script, and judged by its exit code and output.
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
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
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("close", (code) => resolve({ code, output }));
  });
}

describe("check-live-schema", () => {
  type Answer = { status: number; contentType: string; body: string };
  // What the fake REST API answers for each table; a table not listed is missing.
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
    url = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    api?.closeAllConnections();
    await new Promise((resolve) => api?.close(resolve));
  });

  // A project of two tables, alpha and beta, pointed at the fake API.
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

describe("check-migrations", () => {
  // The repo's migrations, with the probe (if any) applied after them all.
  async function check(probe?: string) {
    const dir = temp();
    cpSync(path.join(ROOT, "supabase/migrations"), dir, { recursive: true });
    if (probe) writeFileSync(path.join(dir, "99999999999999_probe.sql"), probe);
    return run("check-migrations.mjs", [dir], ROOT);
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

  // A changed value must go back to Suggested, however it is written (#187).
  it("fails when a Confirmed Fact keeps its status after its value changes", async () => {
    const { code, output } = await check(`
      create or replace function public.set_client_fact_status() returns trigger
      language plpgsql security definer set search_path = '' as $$
      begin
        if tg_op = 'INSERT' then
          new.status := case when new.value is null then null else 'suggested' end;
          new.confirmed_by := null;
          new.confirmed_at := null;
          new.entered_by := nullif(auth.jwt() ->> 'email', '');
          new.entered_at := now();
        else
          new.entered_by := old.entered_by;
          new.entered_at := old.entered_at;
          if new.status = 'confirmed' then
            new.confirmed_at := coalesce(old.confirmed_at, now());
          end if;
        end if;
        return new;
      end $$;`);

    expect(output).toContain("a Confirmed value changed in the app");
    expect(output).toContain("a Confirmed value changed outside the app");
    expect(code).toBe(1);
  }, 60_000);

  it("fails when a Fact's status change goes unlogged", async () => {
    const { code, output } = await check(
      "drop trigger log_client_fact_change on public.client_facts;",
    );

    expect(output).toContain("a Client's Facts were logged as []");
    expect(code).toBe(1);
  }, 60_000);

  it("fails when anon is granted a table through PUBLIC", async () => {
    const { code, output } = await check("grant select on public.callsling_deliveries to public;");

    expect(output).toContain("anon can SELECT public.callsling_deliveries");
    expect(code).toBe(1);
  }, 60_000);

  // Every kind of relation anon could be granted, not only ordinary tables (Sol's review 1, F1).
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
});
