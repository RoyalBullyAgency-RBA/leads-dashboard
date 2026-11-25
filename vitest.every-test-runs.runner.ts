import { TestRunner } from "vitest";
import type { RunnerTestCase } from "vitest";

// Vitest calls this after it has turned an expected failure into a pass, the only place that also
// sees a test that started expecting to fail while it ran.
export default class EveryTestRunsRunner extends TestRunner {
  override onAfterRunTask(test: RunnerTestCase) {
    if (test.fails === true && test.result !== undefined) {
      test.result.state = "fail";
      test.result.errors = [
        { name: "Error", message: "A test that is expected to fail hides what it tests." },
      ];
    }
    super.onAfterRunTask(test);
  }
}
