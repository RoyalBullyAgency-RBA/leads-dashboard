import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

export const main = "c2bb7ccae38042efd6b908dc7af94457b39aa131";
export const filesAtMain = (...paths) =>
  execFileSync("git", ["ls-tree", "-r", "--name-only", main, ...paths], { encoding: "utf8" })
    .trim()
    .split("\n");
export const original = (file) => execFileSync("git", ["show", main + ":" + file]);

export function sandbox() {
  mkdirSync(".proof", { recursive: true });
  return mkdtempSync(resolve(".proof/ingestion-"));
}

export function restore(root, file) {
  const path = resolve(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, original(file));
}

export function candidate(root) {
  for (const path of [
    "relay",
    "supabase/functions",
    "scripts/by-hand.ts",
    "scripts/callsling-copy.ts",
  ]) {
    cpSync(path, resolve(root, path), { recursive: true });
  }
}
