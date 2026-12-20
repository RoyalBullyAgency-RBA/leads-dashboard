// The isolated Vitest projects use the same configuration as npm run check.
import { execFileSync } from "node:child_process";

const [file, report] = process.argv.slice(2);
if (file === undefined || file === "" || report === undefined || report === "") {
  throw new Error("Expected a test file and JUnit destination");
}
const options = /** @type {const} */ ({ stdio: "inherit", windowsHide: true });
execFileSync("bun", ["install", "--frozen-lockfile"], options);
execFileSync(
  process.execPath,
  [
    "node_modules/vitest/vitest.mjs",
    "run",
    "--allowOnly=false",
    "--reporter=default",
    "--reporter=junit",
    "--outputFile.junit=" + report,
    file,
  ],
  options,
);
