// @vitest-environment node
// The relay (callsling-api.ts) under Apache, as on our server, with its .htaccess: PHP's own server, which
// callsling-relay.test.ts uses, ignores .htaccess (#158). Runs the stock php:apache image in
// Docker with the relay folder as its docroot. Skipped where Docker isn't running, except in CI.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const RELAY = path.resolve(__dirname, "../../relay");
const SECRET = "relay-secret-0123456789abcdef";
const IMAGE = "php:8.3-apache";

const docker = (...args: string[]) => spawnSync("docker", args, { encoding: "utf8" });
const dockerRunning = docker("info").status === 0;

describe.skipIf(!dockerRunning && !process.env["CI"])("the relay under Apache", () => {
  const name = `callsling-relay-apache-${process.pid}`;
  let home: string;
  let url: string;

  beforeAll(async () => {
    // index.php reads the secret from two folders above itself, as from the cPanel account's home.
    home = mkdtempSync(path.join(tmpdir(), "callsling-relay-apache-"));
    writeFileSync(path.join(home, "callsling-relay.secret"), `${SECRET}\n`);
    const started = docker(
      "run",
      "-d",
      "--name",
      name,
      "-p",
      "127.0.0.1::80",
      "-e",
      "CALLSLING_RELAY_TEST_PLAIN_HTTP=1",
      // Nothing listens there, so a request the relay passes on comes back "unreachable".
      "-e",
      "CALLSLING_RELAY_UPSTREAM=http://127.0.0.1:9/",
      "-v",
      `${RELAY}:/var/www/html:ro`,
      "-v",
      `${path.join(home, "callsling-relay.secret")}:/var/callsling-relay.secret:ro`,
      IMAGE,
      "bash",
      "-c",
      // The image's stock Apache, with .htaccess and mod_rewrite allowed, as cPanel has them.
      "a2enmod rewrite >/dev/null && sed -i 's/AllowOverride None/AllowOverride All/' " +
        "/etc/apache2/apache2.conf && exec apache2-foreground",
    );
    if (started.status !== 0) throw new Error(`docker run failed: ${started.stderr}`);
    const port = docker("port", name, "80/tcp").stdout.trim().split(":").pop();
    url = `http://127.0.0.1:${port}`;
    for (let tries = 0; ; tries++) {
      try {
        await fetch(`${url}/all-calls`);
        break;
      } catch (error) {
        if (tries > 60) throw error;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
  }, 300_000);

  afterAll(() => {
    docker("rm", "-f", name);
    if (home) rmSync(home, { recursive: true, force: true });
  });

  async function expectRefused(response: Response, status: number) {
    expect(response.status).toBe(status);
    expect(response.headers.get("x-callsling-relay")).toBe("refused");
    expect(await response.json()).toMatchObject({ relay: "refused", reason: expect.any(String) });
  }

  it("refuses an endpoint request without the secret, as under PHP's own server", async () => {
    await expectRefused(await fetch(`${url}/all-calls`, { method: "POST" }), 401);
  });

  it("passes on a good request: a POST to an endpoint with the secret", async () => {
    const response = await fetch(`${url}/all-calls`, {
      method: "POST",
      headers: { "x-callsling-relay-secret": SECRET, "content-type": "application/json" },
      body: "{}",
    });

    expect(response.status).toBe(502);
    expect(response.headers.get("x-callsling-relay")).toBe("unreachable");
  });

  it.each([".user.ini", ".htaccess"])(
    "refuses GET /%s with the relay's marker, without serving it",
    async (file) => {
      await expectRefused(await fetch(`${url}/${file}`), 401);
    },
  );

  // Every file in the docroot, whatever it is, reaches index.php's refusals.
  it.each(readdirSync(RELAY))("never serves /%s, even with the secret", async (file) => {
    const response = await fetch(`${url}/${file}`, {
      headers: { "x-callsling-relay-secret": SECRET },
    });
    const body = await response.text();

    expect(response.headers.get("x-callsling-relay")).toBe("refused");
    expect(body).not.toContain(readFileSync(path.join(RELAY, file), "utf8").slice(0, 40));
  });
});
