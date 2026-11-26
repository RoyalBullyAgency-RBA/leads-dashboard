// Vite's dev server compiles each module the first time a browser asks for it. Without this, the
// first test in every worker waits on that compile inside its own 30 s, which on a busy machine
// took most of it. Opening every page once here, before any test starts, compiles the whole app.
import { chromium, type Browser, type FullConfig } from "@playwright/test";
import { CLIENT_IDS, signedInWith } from "./fake-backend";

const client = `/clients/${CLIENT_IDS.flyingCow}`;
// Each page's own route is split into a chunk of its own, loaded only when that page opens.
const PAGES = [
  "/dashboard",
  "/clients",
  client,
  `${client}/activity`,
  `${client}/callsling`,
  `${client}/config`,
  "/callsling",
  "/global",
  "/health",
  "/staff",
  "/unassigned",
];

async function open(browser: Browser, baseURL: string, path: string) {
  const page = await browser.newPage({ baseURL });
  await signedInWith(page, []);
  await page.goto(path, { waitUntil: "networkidle", timeout: 300_000 });
  await page.close();
}

export default async function warmUp(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL;
  if (baseURL === undefined) throw new Error("The warm-up needs the dev server's baseURL.");
  const started = Date.now();
  const browser = await chromium.launch();
  try {
    // The modules every page shares first, so the pages after it don't each compile them at once.
    await open(browser, baseURL, "/");
    await Promise.all(PAGES.map((path) => open(browser, baseURL, path)));
  } finally {
    await browser.close();
  }
  console.log(
    `Warmed up the dev server in ${String(Math.round((Date.now() - started) / 1000))} s.`,
  );
}
