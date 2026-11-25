import { spawnSync } from "node:child_process";
import path from "node:path";
import type { Reporter, TestCase, TestModule, TestRunEndReason, Vitest } from "vitest/node";

// This suite needs Docker, which CI always has.
const DOCKER_FILE = "src/test/callsling-relay-apache.test.ts";
const DOCKER_SUITE = "the relay under Apache";

const dockerMissing = () =>
  process.env["CI"] === undefined && spawnSync("docker", ["info"]).status !== 0;

const inSkippedDockerSuite = ({ module, parent, options }: TestCase): boolean =>
  module.relativeModuleId === DOCKER_FILE &&
  parent.type === "suite" &&
  parent.fullName === DOCKER_SUITE &&
  parent.options.mode === "skip" &&
  options.mode === "skip";

// Fails the run of `npm run test:check` when a test or suite in it did not run
// or, through the runner, when a test was expected to fail.
export default class EveryTestRuns implements Reporter {
  onInit(vitest: Vitest) {
    for (const { config } of vitest.projects) {
      config.runner = path.join(import.meta.dirname, "vitest.every-test-runs.runner.ts");
    }
  }

  onTestRunEnd(modules: readonly TestModule[], _errors: unknown, reason: TestRunEndReason) {
    // An interrupted run leaves tests unrun and already fails.
    if (reason === "interrupted") return;
    const unrunTests = modules
      .flatMap((module) => [...module.children.allTests()])
      .filter((test) => !["passed", "failed"].includes(test.result().state));
    // A skipped or todo suite with no tests in it passes.
    const unrunSuites = modules
      .flatMap((module) => [...module.children.allSuites()])
      .filter((suite) => suite.state() === "skipped" && suite.children.size === 0);

    const dockerAllowed = unrunTests.some(inSkippedDockerSuite) && dockerMissing();
    const unrun = [
      ...unrunTests.filter((test) => !(dockerAllowed && inSkippedDockerSuite(test))),
      ...unrunSuites,
    ];
    if (unrun.length === 0) return;
    process.exitCode = 1;
    console.error(
      [
        "Every test must run, but these did not:",
        ...unrun.map((task) => `${task.module.relativeModuleId} > ${task.fullName}`),
      ].join("\n  "),
    );
  }
}
