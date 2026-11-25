import type { FullResult, Reporter, TestCase, TestResult } from "@playwright/test/reporter";

export default class EveryTestRuns implements Reporter {
  private readonly unrun = new Set<string>();

  onTestEnd(test: TestCase, result: TestResult) {
    if (result.status === "skipped" || test.expectedStatus !== "passed") {
      this.unrun.add(test.titlePath().filter(Boolean).join(" > "));
    }
  }

  onEnd(result: FullResult): ReturnType<NonNullable<Reporter["onEnd"]>> {
    if (result.status !== "passed" || this.unrun.size === 0) return;
    console.error(["Every test runs and passes, but these did not:", ...this.unrun].join("\n  "));
    return Promise.resolve({ status: "failed" });
  }

  printsToStdio() {
    return false;
  }
}
