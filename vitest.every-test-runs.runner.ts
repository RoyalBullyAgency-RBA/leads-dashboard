import { TestRunner } from "vitest";
import type { RunnerTestCase } from "vitest";

// A reporter sees an expected failure as a pass, and not at all when the test began to expect it
// while running. Vitest calls this after turning the failure into that pass.
export default class EveryTestRunsRunner extends TestRunner {
  override onAfterRunTask(test: RunnerTestCase) {
    if (test.fails === true && test.result !== undefined) {
      test.result.state = "fail";
      test.result.errors = [
        { name: "Error", message: "Every test must pass, but this one is expected to fail." },
      ];
    }
    super.onAfterRunTask(test);
  }
}
