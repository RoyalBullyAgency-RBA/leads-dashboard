// Which screens each browser spec opens, by address, by a link it clicks or by a redirect, so the
// check (strict/browser-specs.ts) runs a spec again only when what it covers changes. A spec's key
// reads its own file, its screens and every file they import, the shared paths and their imports,
// every file in e2e/ that is not a spec, and any file in src/ that no spec's screens import.
// A spec missing here runs on every check and never records a pass, and a strict-tooling test
// fails until it is added.

const routes = "src/routes";
const signIn = `${routes}/index.tsx`;
const dashboard = `${routes}/_authed/dashboard.tsx`;
const clients = `${routes}/_authed/clients/index.tsx`;
const client = `${routes}/_authed/clients/$clientId/index.tsx`;
const activity = `${routes}/_authed/clients/$clientId/activity.tsx`;
const clientCallsling = `${routes}/_authed/clients/$clientId/callsling.tsx`;
const config = `${routes}/_authed/clients/$clientId/config.tsx`;
const callsling = `${routes}/_authed/callsling.tsx`;
const global = `${routes}/_authed/global.tsx`;
const health = `${routes}/_authed/health.tsx`;
const staff = `${routes}/_authed/staff.tsx`;
const unassigned = `${routes}/_authed/unassigned.tsx`;

/** In every spec's key, with what they import: the app's entries, its layout and sign-in. */
export const shared = [
  "src/start.ts",
  "src/server.ts",
  "src/routes/__root.tsx",
  "src/routes/_authed.tsx",
  "public/",
  "playwright.every-test-runs.ts",
];

/** In every spec's key without what they import, as the route tree imports every screen. */
export const sharedAlone = ["src/router.tsx", "src/routeTree.gen.ts"];

/** Each spec in e2e/, by file name, and the screens it opens. */
export const specScreens: Record<string, readonly string[]> = {
  "activity.spec.ts": [client, activity, clientCallsling, config],
  "business-details.spec.ts": [clients, config, client],
  "callsling.spec.ts": [callsling, client, clientCallsling, health],
  "client-domains.spec.ts": [config],
  "clients.spec.ts": [clients, client, config, callsling],
  "config-history.spec.ts": [callsling, config, client],
  "contacts.spec.ts": [clients, config],
  "dashboard.spec.ts": [signIn, dashboard, clients, client, clientCallsling],
  "facade-phones.spec.ts": [config],
  "global.spec.ts": [clients, global, config],
  "health.spec.ts": [clients, health, client],
  "history.spec.ts": [unassigned, client, clientCallsling],
  "jobs-crm.spec.ts": [config],
  "leads.spec.ts": [client, clientCallsling, callsling],
  "recipients.spec.ts": [global, config],
  "recordings.spec.ts": [client],
  "ring-to.spec.ts": [config],
  "sign-in.spec.ts": [signIn, clients],
  "sources.spec.ts": [callsling, clientCallsling, client],
  "staff.spec.ts": [clients, staff, signIn],
  "texts.spec.ts": [unassigned, client, clientCallsling],
  "unassigned.spec.ts": [clients, client, unassigned],
};
