// @vitest-environment node
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { rm } from "node:fs/promises";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { anyString } from "./matchers";

const SECRET = "relay-secret-0123456789abcdef";
const KEY_HEADER = "Token api_key=CS-ABCDEFGHIJKLMNOP12";

type Received = { method: string; url: string; headers: IncomingHttpHeaders; body: string };
type Answer = { status: number; contentType: string; body: string; drop?: boolean };
type Relay = { url: string; home: string; log: () => string; stop: () => Promise<void> };

let fake: Server | undefined;
let upstream: string;
let received: Received[] = [];
let answer: Answer = goodAnswer();
let relay: Relay;
let stopRelay: Relay["stop"] | undefined;

beforeAll(async () => {
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => (body += chunk.toString()));
    request.on("end", () => {
      received.push({
        method: request.method ?? "",
        url: request.url ?? "",
        headers: request.headers,
        body,
      });
      if (answer.drop === true) return void request.socket.destroy();
      response.writeHead(answer.status, { "content-type": answer.contentType });
      response.end(answer.body);
    });
  });
  fake = server;
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  upstream = `http://127.0.0.1:${String(portOf(server))}/api/`;
  relay = await startRelay(`${SECRET}\n`);
  stopRelay = relay.stop;
}, 20_000);

afterAll(async () => {
  await stopRelay?.();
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
      reason: anyString,
    });
  });
});

describe("what the relay refuses", () => {
  async function expectRefused(response: Response, status: number) {
    expect(response.status).toBe(status);
    expect(response.headers.get("x-callsling-relay")).toBe("refused");
    expect(await response.json()).toMatchObject({ relay: "refused", reason: anyString });
    expect(received).toHaveLength(0);
  }

  it("refuses a request without the relay secret", async () => {
    const noSecret = goodHeaders();
    delete noSecret["x-callsling-relay-secret"];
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

describe("how long the relay waits", () => {
  // CallSling stalls for a minute at its midnight. If the app gave up first, Health would blame our
  // server for CallSling's silence, as it did every night from October to 26 November 2026.
  it.each(["callsling-sync", "health-check-now"])(
    "gives up on CallSling, with time to say so, before %s gives up on the relay",
    (fn) => {
      const relaySeconds = Number(
        /CURLOPT_TIMEOUT => (\d+),/.exec(
          readFileSync(path.resolve("relay/index.php"), "utf8"),
        )?.[1],
      );
      const appMs = Number(
        /const REQUEST_TIMEOUT_MS = ([\d_]+);/
          .exec(readFileSync(path.resolve(`supabase/functions/${fn}/index.ts`), "utf8"))?.[1]
          ?.replaceAll("_", ""),
      );
      expect(relaySeconds).toBeGreaterThan(0);
      // Its answer still has to cross the network and PHP.
      expect(relaySeconds * 1000 + 3_000).toBeLessThanOrEqual(appMs);
    },
  );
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

// `php` on the PATH can be a launcher (Scoop's is, on Windows) that exits, when killed, before the
// PHP it started. The tests start that PHP itself, whose exit they can wait for.
let phpBinary: string | undefined;
const findPhp = () =>
  (phpBinary ??= execFileSync("php", ["-r", "echo PHP_BINARY;"], { encoding: "utf8" }));

const DOCROOT = path.join("public_html", "callsling-relay.royalbully.net");

// PHP's own server speaks only plain HTTP, so the tests' relays accept it unless told not to.
async function startRelay(secretFile: string, { plainHttp = true } = {}): Promise<Relay> {
  const home = mkdtempSync(path.join(tmpdir(), "callsling-relay-"));
  mkdirSync(path.join(home, DOCROOT), { recursive: true });
  copyFileSync(path.resolve("relay/index.php"), path.join(home, DOCROOT, "index.php"));
  writeFileSync(path.join(home, "callsling-relay.secret"), secretFile);

  const host = `127.0.0.1:${String(await freePort())}`;
  // PHP's own server doesn't read.user.ini, so its settings are passed as on our server.
  const settings = readFileSync(path.resolve("relay/.user.ini"), "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith(";"))
    .flatMap((line) => ["-d", line.replace(/\s*=\s*/, "=")]);
  const php: ChildProcess = spawn(
    findPhp(),
    [...settings, "-S", host, "-t", DOCROOT, path.join(DOCROOT, "index.php")],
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
  php.stdout?.on("data", (chunk: Buffer) => (log += chunk.toString()));
  php.stderr?.on("data", (chunk: Buffer) => (log += chunk.toString()));
  const url = `http://${host}`;

  const stop = async () => {
    // PHP must have exited before its folder can go (Windows holds a running process's folder).
    if (php.exitCode === null && php.signalCode === null) {
      const exited = new Promise((resolve) => php.once("exit", resolve));
      php.kill();
      await exited;
    }
    // Another program, such as a virus scanner, can hold it a moment; rmSync doesn't retry then.
    await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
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
  const port = portOf(probe);
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

function filesUnder(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const name of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
    const stat = statSync(path.join(dir, name));
    files[name] = `${String(stat.size)}:${String(stat.mtimeMs)}`;
  }
  return files;
}

function portOf(server: Server): number {
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error(`The server isn't listening on a port: ${String(address)}`);
  }
  return address.port;
}
