import { spawnSync } from "node:child_process";
import path from "node:path";
import type { Plugin } from "vitest/config";
import type { Reporter, TestCase, TestSpecification, TestSuite } from "vitest/node";

// These tests need Docker, which CI always has.
const DOCKER_TESTS = "src/test/callsling-relay-apache.test.ts";

const dockerMissing = () =>
  process.env["CI"] === undefined && spawnSync("docker", ["info"]).status !== 0;

// The name that `-t` is matched against.
const fullName = (task: TestCase | TestSuite): string =>
  task.parent.type === "module" ? task.name : `${fullName(task.parent)} ${task.name}`;

// A line selects what starts on it, and a suite selects its tests.
const startsOn = (lines: number[], task: TestCase | TestSuite): boolean =>
  (task.location !== undefined && lines.includes(task.location.line)) ||
  (task.parent.type !== "module" && startsOn(lines, task.parent));

const reporter = (getNamePattern: () => RegExp | undefined): Reporter => {
  let specifications: readonly TestSpecification[] = [];
  return {
    onTestRunStart: (started) => {
      specifications = started;
    },
    onTestRunEnd: (modules, _errors, reason) => {
      // An interrupted run leaves tests unrun and already fails.
      if (reason === "interrupted") return;
      const namePattern = getNamePattern();
      const unrun = modules.flatMap((module) => {
        const { testLines: lines = [], testIds: ids } =
          specifications.find(({ taskId }) => taskId === module.id) ?? {};
        const isOnSelectedLine = (task: TestCase | TestSuite) =>
          lines.length === 0 || startsOn(lines, task);
        const tests = [...module.children.allTests()].filter(
          (test) =>
            !["passed", "failed"].includes(test.result().state) &&
            isOnSelectedLine(test) &&
            (ids === undefined || ids.includes(test.id)) &&
            (namePattern === undefined || fullName(test).match(namePattern) !== null),
        );
        // A skipped or todo suite with no tests in it passes.
        const suites = [...module.children.allSuites()].filter(
          (suite) =>
            suite.state() === "skipped" && suite.children.size === 0 && isOnSelectedLine(suite),
        );
        const allowed =
          module.relativeModuleId === DOCKER_TESTS &&
          suites.length === 0 &&
          tests.every((test) => test.options.mode === "skip") &&
          tests.length > 0 &&
          dockerMissing();
        return allowed
          ? []
          : [...tests, ...suites].map((task) => `${module.relativeModuleId} > ${task.fullName}`);
      });
      if (unrun.length === 0) return;
      process.exitCode = 1;
      console.error(
        [
          "Every test runs, but these did not (to run only some, use `-t` or `file:line`):",
          ...unrun,
        ].join("\n  "),
      );
    },
  };
};

// A plugin sets these because `--allowOnly`, `--reporter` and `--runner` replace the config's.
export const everyTestRuns = (): Plugin => ({
  name: "every-test-runs",
  configureVitest: ({ project, vitest }) => {
    for (const config of [project.config, vitest.config]) {
      config.allowOnly = false;
      config.runner = path.join(import.meta.dirname, "vitest.every-test-runs.runner.ts");
    }
    // It drops a file whose tests are all skipped before the reporter sees it.
    vitest.config.experimental.preParse = false;
    vitest.config.reporters.push(reporter(() => vitest.getGlobalTestNamePattern()));
  },
});
