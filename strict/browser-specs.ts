// The browser tests as one part of the check per spec in e2e/, each keyed on what e2e/spec-map.ts
// says it covers. A spec missing from the map has no key, so it runs every time and records no
// pass. A spec the branch added or edited since its merge base runs 3 times.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { shared, sharedAlone, specScreens } from "../e2e/spec-map.ts";
import type { SpecRuns } from "../e2e/spec-runs.ts";
import {
  type Claim,
  type Command,
  type RepoFile,
  type ReusedPart,
  anyOf,
  git,
  keyFrom,
  objectIds,
} from "./passes.ts";

/** The branch whose merge base tells which specs this branch added or edited. */
const defaultBranch = "origin/main";

export type SpecMap = {
  shared: readonly string[];
  sharedAlone: readonly string[];
  specScreens: Readonly<Record<string, readonly string[]>>;
};

/** Every path a spec may read lies here, so the browser tests claim it all. */
export const browserTestsClaim = anyOf("e2e/", "src/", "public/", "playwright.every-test-runs.ts");

const isSpec = (path: string) => /^e2e\/[^/]+\.spec\.ts$/u.test(path);

/** The app's code the dev server may serve: src/ without the unit tests and their helpers. */
const isAppSource = (path: string) =>
  path.startsWith("src/") && !path.startsWith("src/test/") && !/\.test\.[^/]+$/u.test(path);

/** Each e2e/*.spec.ts on disk, from the root. */
export function specFiles(root: string): string[] {
  const directory = join(root, "e2e");
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => name.endsWith(".spec.ts"))
    .sort()
    .map((name) => `e2e/${name}`);
}

const defaultMap: SpecMap = { shared, sharedAlone, specScreens };

/** Each e2e/*.spec.ts on disk that the map leaves out. */
export function unmappedSpecs(root: string, map: SpecMap = defaultMap): string[] {
  return specFiles(root).filter(
    (spec) => !Object.hasOwn(map.specScreens, spec.slice("e2e/".length)),
  );
}

const isFile = (path: string) => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

const importPattern = /\b(?:from|import)\s*\(?\s*["']([^"']+)["']/gu;
const extensions = ["", ".ts", ".tsx", ".js", ".jsx", "/index.ts", "/index.tsx"];

/** The repo's file an import names, or undefined for a package's. */
function resolveImport(root: string, from: string, specifier: string): string | undefined {
  const path = specifier.replace(/\?.*$/u, "");
  const base = path.startsWith("@/")
    ? `src/${path.slice(2)}`
    : path.startsWith(".")
      ? posix.join(posix.dirname(from), path)
      : undefined;
  if (base === undefined) return undefined;
  return extensions.map((extension) => base + extension).find((file) => isFile(join(root, file)));
}

/** The files, and every repo file they import, directly or not. */
function withImports(root: string, files: readonly string[]): Set<string> {
  const reached = new Set<string>();
  const visit = (file: string) => {
    if (reached.has(file)) return;
    reached.add(file);
    if (!/\.[cm]?[jt]sx?$/u.test(file) || !isFile(join(root, file))) return;
    for (const [, specifier] of readFileSync(join(root, file), "utf8").matchAll(importPattern)) {
      if (specifier === undefined) continue;
      const imported = resolveImport(root, file, specifier);
      if (imported !== undefined) visit(imported);
    }
  };
  for (const file of files) visit(file);
  return reached;
}

export type SpecRun = {
  spec: string;
  /** Undefined for a spec missing from the map, which records no pass. */
  key: string | undefined;
  /** Whether the branch added or edited it, so it runs 3 times. */
  repeated: boolean;
};

/** What each spec in the map reads beyond the global inputs. */
function specReads(root: string, map: SpecMap): Map<string, (path: string) => boolean> {
  const directories = map.shared.filter((path) => path.endsWith("/"));
  const sharedFiles = withImports(
    root,
    map.shared.filter((path) => !path.endsWith("/")),
  );
  for (const path of map.sharedAlone) sharedFiles.add(path);
  const covered = new Map(
    Object.entries(map.specScreens).map(([name, screens]) => [
      `e2e/${name}`,
      withImports(root, screens),
    ]),
  );
  const coveredBySome = new Set([...covered.values()].flatMap((files) => [...files]));
  const everySpecReads = (path: string) =>
    sharedFiles.has(path) ||
    anyOf(...directories)(path) ||
    (path.startsWith("e2e/") && !isSpec(path)) ||
    // App code no screen imports may still be served, so it is in every spec's key.
    (isAppSource(path) && !coveredBySome.has(path));
  return new Map(
    [...covered].map(([spec, files]) => [
      spec,
      (path: string) => path === spec || files.has(path) || everySpecReads(path),
    ]),
  );
}

/** Specs whose object ID on disk differs from the merge base's, or all when there is none. */
async function editedSpecs(root: string, files: RepoFile[]): Promise<Set<string>> {
  const specs = files.filter(({ path }) => isSpec(path));
  const everySpec = new Set(specs.map(({ path }) => path));
  let base: string;
  try {
    base = (await git(root, ["merge-base", "HEAD", defaultBranch])).trim();
  } catch {
    return everySpec;
  }
  const atBase = new Map(
    (await git(root, ["ls-tree", "-r", "-z", base, "--", "e2e/"]))
      .split("\0")
      .filter((line) => line !== "")
      .map((line) => {
        const [info = "", path = ""] = line.split("\t");
        return [path, info.split(" ")[2]] as const;
      }),
  );
  return new Set(
    specs
      .filter(({ path, entry }) => entry.split(" ")[1] !== atBase.get(path))
      .map(({ path }) => path),
  );
}

/** Each spec on disk, its key and whether it runs 3 times. `everyPart` is every part's claim. */
export async function specRuns(
  run: Command,
  everyPart: readonly Claim[],
  root: string,
  map: SpecMap = defaultMap,
): Promise<SpecRun[]> {
  const files = await objectIds(root);
  const edited = await editedSpecs(root, files);
  const reads = specReads(root, map);
  return specFiles(root).map((spec) => {
    const reading = reads.get(spec);
    const part: ReusedPart | undefined =
      reading === undefined
        ? undefined
        : { name: `browser tests: ${spec}`, run, reads: reading, extra: () => [] };
    return {
      spec,
      key: part === undefined ? undefined : keyFrom(part, everyPart, files, root),
      repeated: edited.has(spec),
    };
  });
}

/** The runs for Playwright's config, in its `specRunsVariable`. */
export function specRunsFor(runs: readonly SpecRun[]): SpecRuns {
  return {
    once: runs.filter(({ repeated }) => !repeated).map(({ spec }) => spec),
    repeated: runs.filter(({ repeated }) => repeated).map(({ spec }) => spec),
  };
}
