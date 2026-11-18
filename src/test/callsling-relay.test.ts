// @vitest-environment node
// The relay (callsling-api.ts), black box: relay/index.php served by PHP's own web server, in front of a
// fake CallSling. Needs `php` with curl on the PATH, as on our server.
import { spawn, type ChildProcess } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const SECRET = "relay-secret-0123456789abcdef";
const KEY_HEADER = "Token api_key=CS-ABCDEFGHIJKLMNOP12";

type Received = { method: string; url: string; headers: IncomingHttpHeaders; body: string };
// `drop` closes the connection without answering, as an unreachable CallSling would.
type Answer = { status: number; contentType: string; body: string; drop?: boolean };
type Relay = { url: string; home: string; log: () => string; stop: () => Promise<void> };

let fake: Server;
let upstream: string;
let received: Received[] = [];
let answer: Answer = goodAnswer();
let relay: Relay;

beforeAll(async () => {
  fake = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      received.push({
        method: request.method ?? "",
        url: request.url ?? "",
        headers: request.headers,
        body,
      });
      if (answer.drop) return void request.socket.destroy();
      response.writeHead(answer.status, { "content-type": answer.contentType });
      response.end(answer.body);
    });
  });
  await new Promise<void>((resolve) => fake.listen(0, "127.0.0.1", resolve));
  upstream = `http://127.0.0.1:${(fake.address() as AddressInfo).port}/api/`;
  relay = await startRelay(`${SECRET}\n`);
}, 20_000);

afterAll(async () => {
  await relay?.stop();
  fake?.closeAllConnections();
  await new Promise((resolve) => fake?.close(resolve));
});

beforeEach(() => {
  received = [];
  answer = goodAnswer();
});

describe("a good request", () => {
  it("reaches CallSling's endpoint with its body and API key header unchanged, and no relay secret", async () => {
    const body = '{"page":1,"per_page":1,"date_range":"today"}';
    await send(relay, "/all-calls", { body });

    expect(received).toHaveLength(1);
    const [request] = received;
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe("/api/all-calls");
    expect(request?.body).toBe(body);
    expect(request?.headers["authorizationtoken"]).toBe(KEY_HEADER);
    expect(request?.headers["content-type"]).toBe("application/json");
    expect(JSON.stringify(request?.headers)).not.toContain(SECRET);
  });

  // PHP would otherwise parse a form or upload itself, before the relay runs, and the body
  // would never reach CallSling.
  it("passes on a body of any type unchanged, a multipart upload included", async () => {
    const type = "multipart/form-data; boundary=XyZ";
    const body =
      '--XyZ\r\nContent-Disposition: form-data; name="file"; filename="a.txt"\r\n\r\nhello\r\n--XyZ--\r\n';
    await send(relay, "/all-calls", { body, headers: { ...goodHeaders(), "content-type": type } });

    expect(received[0]?.body).toBe(body);
    expect(received[0]?.headers["content-type"]).toBe(type);
  });

  it("gets CallSling's status and body back unchanged", async () => {
    answer = {
      status: 403,
      contentType: "application/json",
      body: '{"status":"error","message":"Your server IP is not authorized"}',
    };
    const response = await send(relay, "/all-calls", { body: "{}" });

    expect(response.status).toBe(403);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.text()).toBe(answer.body);
  });

  it("marks the answer as passed on from CallSling", async () => {
    const response = await send(relay, "/all-calls", { body: "{}" });
    expect(response.headers.get("x-callsling-relay")).toBe("forwarded");
  });

  it("says so in its own marked answer when CallSling can't be reached", async () => {
    answer = { ...goodAnswer(), drop: true };
    const response = await send(relay, "/all-calls", { body: "{}" });

    expect(response.status).toBe(502);
    expect(response.headers.get("x-callsling-relay")).toBe("unreachable");
    expect(await response.json()).toMatchObject({
      relay: "unreachable",
      reason: expect.any(String),
    });
  });
});

describe("what the relay refuses", () => {
  // The relay's own answer, which the app tells apart from anything CallSling says.
  async function expectRefused(response: Response, status: number) {
    expect(response.status).toBe(status);
    expect(response.headers.get("x-callsling-relay")).toBe("refused");
    expect(await response.json()).toMatchObject({ relay: "refused", reason: expect.any(String) });
    expect(received).toHaveLength(0);
  }

  it("refuses a request without the relay secret", async () => {
    const { "x-callsling-relay-secret": _, ...noSecret } = goodHeaders();
    await expectRefused(await send(relay, "/all-calls", { headers: noSecret, body: "{}" }), 401);
  });

  it("refuses a request with the wrong relay secret", async () => {
    const headers = { ...goodHeaders(), "x-callsling-relay-secret": `${SECRET}x` };
    await expectRefused(await send(relay, "/all-calls", { headers, body: "{}" }), 401);
  });

  it("refuses everything while the server has no secret set, even a request with an empty one", async () => {
    const unset = await startRelay("  \n");
    try {
      const headers = { ...goodHeaders(), "x-callsling-relay-secret": "" };
      await expectRefused(await send(unset, "/all-calls", { headers, body: "{}" }), 500);
      await expectRefused(await send(unset, "/all-calls", { body: "{}" }), 500);
    } finally {
      await unset.stop();
    }
  }, 20_000);

  it("refuses plain HTTP, which would carry the key and secret unencrypted", async () => {
    const httpsOnly = await startRelay(
      `${SECRET}
`,
      { plainHttp: false },
    );
    try {
      await expectRefused(await send(httpsOnly, "/all-calls", { body: "{}" }), 403);
    } finally {
      await httpsOnly.stop();
    }
  }, 20_000);

  it.each(["GET", "PUT", "DELETE"])("refuses %s, even with the secret", async (method) => {
    await expectRefused(await send(relay, "/all-calls", { method }), 405);
  });

  it.each([
    "/",
    "/all-calls/extra",
    "/api/all-calls",
    "/all-calls%2Fx",
    "/all%20calls",
    "/all-calls?page=2",
    "/All-Calls",
  ])("refuses %s, which doesn't name one CallSling endpoint", async (pathname) => {
    await expectRefused(await send(relay, pathname, { body: "{}" }), 404);
  });
});

describe("what the relay keeps", () => {
  // The request log is the web server's (on our server, Apache's access log: endpoint, status,
  // time); the relay writes nothing itself.
  it("writes nothing to disk and prints no body, key or secret", async () => {
    const before = filesUnder(relay.home);
    const body = '{"page":1,"per_page":100,"date_range":"all_time","marker":"body-7f3a"}';
    answer = {
      ...goodAnswer(),
      body: '{"status":"success","data":{"calls":[{"caller":"+15550001111"}]}}',
    };
    await send(relay, "/all-calls", { body });
    await send(relay, "/all-calls", {
      body,
      headers: { ...goodHeaders(), "x-callsling-relay-secret": "wrong" },
    });

    expect(filesUnder(relay.home)).toEqual(before);
    for (const kept of [SECRET, "wrong", KEY_HEADER, "CS-ABCD", "body-7f3a", "+15550001111"]) {
      expect(relay.log()).not.toContain(kept);
    }
  });
});

function send(
  to: Relay,
  pathname: string,
  init: { method?: string; headers?: Record<string, string>; body?: string } = {},
) {
  return fetch(`${to.url}${pathname}`, {
    method: init.method ?? "POST",
    headers: init.headers ?? goodHeaders(),
    ...(init.body === undefined ? {} : { body: init.body }),
  });
}

function goodHeaders(): Record<string, string> {
  return {
    "x-callsling-relay-secret": SECRET,
    authorizationtoken: KEY_HEADER,
    "content-type": "application/json",
  };
}

function goodAnswer(): Answer {
  return { status: 200, contentType: "application/json", body: '{"status":"success","data":{}}' };
}

// As installed on our server, where cPanel keeps subdomain docroots inside public_html: the relay
// is the docroot's index.php, its secret in the account's home, beside public_html.
const DOCROOT = path.join("public_html", "callsling-relay.royalbully.net");

// PHP's own server speaks only plain HTTP, so the tests' relays accept it unless told not to.
async function startRelay(secretFile: string, { plainHttp = true } = {}): Promise<Relay> {
  const home = mkdtempSync(path.join(tmpdir(), "callsling-relay-"));
  mkdirSync(path.join(home, DOCROOT), { recursive: true });
  copyFileSync(path.resolve("relay/index.php"), path.join(home, DOCROOT, "index.php"));
  writeFileSync(path.join(home, "callsling-relay.secret"), secretFile);

  const port = await freePort();
  // PHP's own server doesn't read .user.ini, so its settings are passed as on our server.
  const settings = readFileSync(path.resolve("relay/.user.ini"), "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith(";"))
    .flatMap((line) => ["-d", line.replace(/\s*=\s*/, "=")]);
  const php: ChildProcess = spawn(
    "php",
    [...settings, "-S", `127.0.0.1:${port}`, "-t", DOCROOT, path.join(DOCROOT, "index.php")],
    {
      cwd: home,
      env: {
        ...process.env,
        CALLSLING_RELAY_UPSTREAM: upstream,
        ...(plainHttp ? { CALLSLING_RELAY_TEST_PLAIN_HTTP: "1" } : {}),
      },
    },
  );
  let log = "";
  php.stdout?.on("data", (chunk) => (log += chunk));
  php.stderr?.on("data", (chunk) => (log += chunk));
  const url = `http://127.0.0.1:${port}`;

  const stop = async () => {
    // PHP must have exited before its folder can go (Windows holds a running process's folder).
    if (php.exitCode === null) {
      const exited = new Promise((resolve) => php.once("exit", resolve));
      php.kill();
      await exited;
    }
    // Windows can hold the folder a moment after the exit; rmSync retries EPERM and EBUSY.
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  };

  for (let tries = 0; tries < 100; tries++) {
    if (php.exitCode !== null) break;
    try {
      await fetch(url, { method: "HEAD" });
      return { url, home, log: () => log, stop };
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  await stop();
  throw new Error(`The relay never answered. Is php (with curl) on the PATH? ${log}`);
}

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

// Every file under the relay's home, with its size and time, to show nothing was written.
function filesUnder(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const name of readdirSync(dir, { recursive: true }) as string[]) {
    const stat = statSync(path.join(dir, name));
    files[name] = `${stat.size}:${stat.mtimeMs}`;
  }
  return files;
}
