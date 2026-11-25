import { createRequire } from "node:module";
import type { FullResult, Reporter, Suite, TestCase, TestResult } from "@playwright/test/reporter";

type LoadedSuite = Suite & {
  _staticAnnotations: { type: string }[];
  _modifiers: { type: string }[];
};

// The copy of Playwright that runs the tests.
const { test: internals } = createRequire(
  createRequire(import.meta.url).resolve("@playwright/test/package.json"),
)("playwright/lib/common") as {
  test: { Suite: { prototype: { _deepClone: (this: LoadedSuite) => LoadedSuite } } };
};

const keepsTestsFromRunning = ({ type }: { type: string }) =>
  ["skip", "fixme", "fail"].includes(type);

const nameOf = (entry: Suite | TestCase) => entry.titlePath().filter(Boolean).join(" > ");

// Fails the run of `npm run test:e2e:check` when a test, suite or step in it did not run, or a test
// was expected to fail.
export default class EveryTestRuns implements Reporter {
  private readonly unrun = new Set<string>();
  private sawFile = false;
  private root: Suite | undefined;

  constructor() {
    // Playwright drops suites with no tests before a reporter sees them, so a skipped one is
    // looked for as Playwright copies each loaded file.
    const original = internals.Suite.prototype._deepClone;
    const onFile = (file: LoadedSuite) => {
      this.sawFile = true;
      this.collectEmptySkipped(file);
    };
    internals.Suite.prototype._deepClone = function () {
      if (this.type === "file") onFile(this);
      return original.call(this);
    };
  }

  private collectEmptySkipped(suite: LoadedSuite) {
    const skipped = [...suite._staticAnnotations, ...suite._modifiers].some(keepsTestsFromRunning);
    if (skipped && suite.allTests().length === 0) this.unrun.add(nameOf(suite));
    for (const child of suite.suites) this.collectEmptySkipped(child as LoadedSuite);
  }

  onBegin(_config: unknown, root: Suite) {
    this.root = root;
  }

  onStepEnd(...[test, , step]: Parameters<NonNullable<Reporter["onStepEnd"]>>) {
    if (step.annotations.some(keepsTestsFromRunning)) {
      this.unrun.add(`${nameOf(test)} > ${step.titlePath().join(" > ")}`);
    }
  }

  // A retry overwrites the test's expected status, so each attempt is judged as it ends.
  onTestEnd(test: TestCase, result: TestResult) {
    if (result.status === "skipped" || test.expectedStatus !== "passed") {
      this.unrun.add(nameOf(test));
    }
  }

  onEnd(result: FullResult): ReturnType<NonNullable<Reporter["onEnd"]>> {
    // An interrupted or timed-out run leaves tests unrun and already fails.
    if (result.status === "interrupted" || result.status === "timedout") return Promise.resolve();
    if (this.root !== undefined && !this.sawFile) {
      console.error("This check can't see empty skipped suites in this version of Playwright.");
      return Promise.resolve({ status: "failed" });
    }
    for (const test of this.root?.allTests() ?? []) {
      if (test.results.length === 0) this.unrun.add(nameOf(test));
    }
    if (this.unrun.size === 0) return Promise.resolve();
    console.error(["Every test must run and pass, but these did not:", ...this.unrun].join("\n  "));
    return Promise.resolve({ status: "failed" });
  }
}
