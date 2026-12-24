import { expect, it, vi } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { digest, verify } from "../test-coverage.mjs";
import { createRuns, outcome, plan, selection } from "./runner.mjs";

const testCase = {
  id: "first",
  title: "uses [1] + 2?",
  runnerName: "Prices uses [1] + 2?",
  file: "ui/src/price.test.ts",
  flags: [],
};
const other = { ...testCase, id: "other", file: "backend/tests/integration/plans/price.test.ts" };

/**
 * @given The catalog has a test with regex punctuation and an integration test.
 * @when A developer selects both IDs.
 * @then The name is literal and anchored and integration uses the guarded repository command.
 * @reviewed 65620db917f9eac65690f84f
 */
it("plans exact names and keeps database selection inside the test runner", () => {
  const [unit, integration] = selection([testCase, other], ["first", "other"]).map(plan);
  expect(unit.args.slice(0, 3)).toEqual(["test", "--isolate", "./src/price.test.ts"]);
  const pattern = new RegExp(unit.args[unit.args.indexOf("--test-name-pattern") + 1]);
  expect(pattern.test(testCase.runnerName)).toBe(true);
  expect(pattern.test(testCase.runnerName + " extra")).toBe(false);
  expect([integration.bin, ...integration.args]).toEqual(["bun", "run", "test:int"]);
  expect(integration.env.EXPLORER_INTEGRATION_FILE).toBe("tests/integration/plans/price.test.ts");
});

/**
 * @given A backend unit, runner and script case are cataloged.
 * @when Each is planned.
 * @then Bun receives an exact ./ path and only the unit case loads the test environment file.
 */
it("plans backend unit and tooling cases with bun test and exact paths", () => {
  const planned = (file) => plan({ ...testCase, file: `backend/${file}` });
  const pattern = ["--test-name-pattern", String.raw`^Prices uses \[1\] \+ 2\?$`];
  expect(planned("tests/unit/price.test.ts")).toEqual({
    repo: "backend",
    bin: "bun",
    args: ["--env-file=.env.test", "test", "--isolate", "./tests/unit/price.test.ts", ...pattern],
    kind: "bun",
  });
  for (const file of ["tests/integration-runner/partition.test.ts", "scripts/check.test.mjs"])
    expect(planned(file).args).toEqual(["test", `./${file}`, ...pattern]);
});

/**
 * @given A backend integration case is cataloged.
 * @when It is planned.
 * @then The guarded command receives the unprefixed file and anchored name through the environment.
 */
it("plans backend integration cases through the guarded runner", () => {
  expect(plan(other)).toEqual({
    repo: "backend",
    bin: "bun",
    args: ["run", "test:int"],
    env: {
      EXPLORER_INTEGRATION_FILE: "tests/integration/plans/price.test.ts",
      EXPLORER_INTEGRATION_PATTERN: String.raw`^Prices uses \[1\] \+ 2\?$`,
    },
    kind: "bun",
  });
});

/**
 * @given A selection may be invalid, skipped or ambiguous.
 * @when It reaches the runner.
 * @then Validation rejects the whole batch before launch.
 */
it("refuses unknown, duplicate, skipped and ambiguous selections", () => {
  for (const ids of [[], ["alien"], ["first", "first"], ["first", "alien"]])
    expect(() => selection([testCase], ids)).toThrow();
  expect(() => selection([{ ...testCase, flags: ["skip"] }], ["first"])).toThrow();
  expect(() => selection([testCase, { ...testCase, id: "second" }], ["first"])).toThrow();
  expect(() => plan({ ...testCase, file: "ui/src/../outside" })).toThrow();
});

/**
 * @given A process may exit successfully without executing the requested case.
 * @when Result counts are read from each framework.
 * @then No match and unexpected counts never appear as successful executions.
 * @reviewed 7cd82afc76ff08c88fefbdd1
 */
it("requires positive proof of the expected execution count", () => {
  expect(outcome("bun", 0, " 1 pass\n 2 filtered out")).toBe("passed");
  expect(outcome("bun", 0, "[w1001]  1 pass\n[w1001]  0 fail")).toBe("passed");
  const unmatched =
    'bun test v1.5.0 (9749a871a)\n\nerror: regex "^no such test$" matched 0 tests. Searched 1 file (skipping 7 tests) [683.00ms]\n';
  expect(outcome("bun", 1, unmatched)).toBe("no result");
  expect(outcome("bun", 1, " 0 pass\n 1 fail")).toBe("failed");
  expect(outcome("bun", 0, " 2 pass")).toBe("unexpected count");
  expect(outcome("playwright", 0, "  2 passed (6s)")).toBe("passed");
  expect(outcome("playwright", 1, "  2 passed")).toBe("failed");
});

/**
 * @given A group begins with a failed case.
 * @when The queue finishes and the explorer reopens.
 * @then Execution remains serial, the second case runs and both outcomes persist.
 */
it("retains completed history and continues after a failure", async () => {
  const root = mkdtempSync(join(tmpdir(), "edara-run-"));
  try {
    const run = vi.fn(async (_, item) => ({ status: item.id === "first" ? "failed" : "passed" }));
    const queue = createRuns(root, run);
    queue.start([testCase, other], ["first", "other"], "v1");
    expect(() => queue.start([testCase], ["first"], "v1")).toThrow();
    await vi.waitFor(() => expect(queue.history[1].status).toBe("passed"));
    expect(createRuns(root).history.map((t) => t.status)).toEqual(["failed", "passed"]);
    expect(run).toHaveBeenCalledTimes(2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/**
 * @given One reviewed behavior depends on a source file and an assertion file.
 * @when Either file changes or the behavior disappears from the index.
 * @then The repository check reports the regression while accepting line ending changes.
 */
it("guards reviewed source, tests and removed behavior records", () => {
  const paths = ["src/example.ts", "tests/example.test.ts"];
  const manifest = {
    behaviors: [{ id: "a", statement: "Preserve state", files: paths }],
    files: Object.fromEntries(paths.map((p) => [p, digest("one\n")])),
  };
  expect(verify(manifest, manifest, () => "one\r\n")).toEqual([]);
  for (const file of paths)
    expect(verify(manifest, manifest, (p) => (p === file ? "two" : "one\n")).join()).toContain(
      file,
    );
  expect(verify({ ...manifest, behaviors: [] }, manifest, () => "one\n").join()).toContain(
    "Removed reviewed behavior",
  );
});
