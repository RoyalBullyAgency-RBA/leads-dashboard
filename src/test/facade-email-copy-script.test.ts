// @vitest-environment node
// The servers' pass-through script (#200, facade-email/copy.php), black box: a message on its
// input as Exim's pipe hands it over, against a stub intake. Exim reads exit 0 as delivered and
// 75 as "try again later"; any output at all bounces the mail to its sender, so there must be none.
// Needs `php` with curl on the PATH, as on our servers.
import { spawn } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const SECRET = "intake-secret-0123456789abcdef";
// CRLF lines and a byte that isn't UTF-8, as mail may carry.
const MESSAGE = Buffer.concat([
  Buffer.from("From: Jane <jane@example.org>\r\nTo: info@flyingcowroofing.com\r\nSubject: Caf"),
  Buffer.from([0xe9]),
  Buffer.from("\r\n\r\nA roof, please.\r\n"),
]);

type Received = { url: string; headers: IncomingHttpHeaders; body: Buffer };
// `hang` never answers, as a stuck intake wouldn't; `drop` closes the connection.
type Answer = { status: number; stored: boolean; hang?: boolean; drop?: boolean };

let stub: Server;
let stubUrl: string;
let received: Received[] = [];
let answer: Answer;
let dir: string;

beforeAll(async () => {
  stub = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      received.push({
        url: request.url ?? "",
        headers: request.headers,
        body: Buffer.concat(chunks),
      });
      if (answer.hang) return;
      if (answer.drop) return void request.socket.destroy();
      response.writeHead(answer.status, answer.stored ? { "x-facade-email-copy": "stored" } : {});
      response.end(answer.stored ? "Stored." : "No");
    });
  });
  await new Promise<void>((resolve) => stub.listen(0, "127.0.0.1", resolve));
  stubUrl = `http://127.0.0.1:${(stub.address() as AddressInfo).port}/functions/v1/facade-email-copy`;

  // Installed as on a server: the script, with its secret beside it.
  dir = mkdtempSync(path.join(tmpdir(), "facade-email-copy-"));
  copyFileSync(path.resolve("facade-email/copy.php"), path.join(dir, "copy.php"));
  writeFileSync(path.join(dir, "copy.secret"), `${SECRET}\n`);
});

afterAll(async () => {
  stub?.closeAllConnections();
  await new Promise((resolve) => stub?.close(resolve));
  if (dir) rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  received = [];
  answer = { status: 200, stored: true };
});

// As Exim's pipe transport runs it: the message on stdin, the recipient in its environment.
function run(
  input: Buffer,
  {
    env = { RECIPIENT: "info@flyingcowroofing.com" },
    url = stubUrl,
    script = path.join(dir, "copy.php"),
  }: { env?: Record<string, string>; url?: string; script?: string } = {},
): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn("php", ["-q", script], {
      // Only what PHP needs to start and find its curl, so the recipient comes from `env` alone.
      env: {
        ...Object.fromEntries(
          ["PATH", "SystemRoot", "PHPRC", "PHP_INI_SCAN_DIR"].flatMap((name) =>
            process.env[name] === undefined ? [] : [[name, process.env[name]]],
          ),
        ),
        FACADE_EMAIL_COPY_URL: url,
        FACADE_EMAIL_COPY_TIMEOUT: "2",
        ...env,
      },
    });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, output }));
    child.stdin.end(input);
  });
}

describe("Facade email copy script", () => {
  it("posts the message word for word with its recipient and secret, and exits 0 once stored", async () => {
    const { code, output } = await run(MESSAGE);

    expect(code).toBe(0);
    expect(output).toBe("");
    expect(received).toHaveLength(1);
    expect(received[0]?.body.equals(MESSAGE)).toBe(true);
    expect(new URL(received[0]?.url ?? "", "http://x").searchParams.get("recipient")).toBe(
      "info@flyingcowroofing.com",
    );
    expect(received[0]?.headers["x-facade-email-secret"]).toBe(SECRET);
    expect(received[0]?.headers["content-type"]).toBe("message/rfc822");
  });

  it("takes the recipient from LOCAL_PART and DOMAIN when RECIPIENT isn't set", async () => {
    const { code } = await run(MESSAGE, {
      env: { LOCAL_PART: "made.up+tag", DOMAIN: "flyingcowroofing.com" },
    });

    expect(code).toBe(0);
    expect(new URL(received[0]?.url ?? "", "http://x").searchParams.get("recipient")).toBe(
      "made.up+tag@flyingcowroofing.com",
    );
  });

  it.each([
    ["refused", { status: 401, stored: false }],
    ["answered 500", { status: 500, stored: false }],
    ["answered 200 without saying stored", { status: 200, stored: false }],
    ["dropped the connection", { status: 0, stored: false, drop: true }],
  ])("exits 75 with no output when the intake %s", async (_, given) => {
    answer = given;

    const { code, output } = await run(MESSAGE);

    expect(code).toBe(75);
    expect(output).toBe("");
  });

  it("exits 75 with no output when the intake times out", async () => {
    answer = { status: 0, stored: false, hang: true };

    const { code, output } = await run(MESSAGE);

    expect(code).toBe(75);
    expect(output).toBe("");
  }, 15_000);

  it("exits 75 with no output when the intake is unreachable", async () => {
    const { code, output } = await run(MESSAGE, { url: "http://127.0.0.1:9/functions/v1/x" });

    expect(code).toBe(75);
    expect(output).toBe("");
  });

  it("exits 75 with no output and posts nothing without a recipient", async () => {
    const { code, output } = await run(MESSAGE, { env: {} });

    expect(code).toBe(75);
    expect(output).toBe("");
    expect(received).toEqual([]);
  });

  it("exits 75 with no output and posts nothing without its secret file", async () => {
    const bare = mkdtempSync(path.join(tmpdir(), "facade-email-copy-bare-"));
    copyFileSync(path.resolve("facade-email/copy.php"), path.join(bare, "copy.php"));
    try {
      const { code, output } = await run(MESSAGE, { script: path.join(bare, "copy.php") });

      expect(code).toBe(75);
      expect(output).toBe("");
      expect(received).toEqual([]);
    } finally {
      rmSync(bare, { recursive: true, force: true });
    }
  });
});
