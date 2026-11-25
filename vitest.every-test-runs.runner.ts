import { TestRunner } from "vitest";
import type { RunnerTestCase } from "vitest";

// A reporter sees an expected failure as a pass, and not at all when the test began to expect it
// while running. Vitest reads `fails` only after the last attempt, so a retry can clear it.
export default class EveryTestRunsRunner extends TestRunner {
  private readonly expectedToFail = new WeakSet<RunnerTestCase>();

  override async onBeforeRunTask(test: RunnerTestCase) {
    await super.onBeforeRunTask(test);
    let fails = test.fails;
    const record = () => {
      if (fails === true) this.expectedToFail.add(test);
    };
    record();
    Object.defineProperty(test, "fails", {
      configurable: true,
      enumerable: true,
      get: () => fails,
      set: (value: typeof fails) => {
        fails = value;
        record();
      },
    });
  }

  // Vitest calls this after turning an expected failure into a pass.
  override onAfterRunTask(test: RunnerTestCase) {
    if (this.expectedToFail.has(test) && test.result !== undefined) {
      test.result.state = "fail";
      test.result.errors = [
        ...(test.result.errors ?? []),
        { name: "Error", message: "Every test must pass, but this one is expected to fail." },
      ];
    }
    super.onAfterRunTask(test);
  }
}
