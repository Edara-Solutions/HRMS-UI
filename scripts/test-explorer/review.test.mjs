import { expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { discover } from "./catalog.mjs";
import { readRequirements } from "./insights.mjs";
import { applyDecisions, fingerprint, markdown, reviewCases } from "./review.mjs";

/**
 * @given A test says it rejects an operation but only checks a successful response.
 * @when The quality scan compares the title with its assertion.
 * @then The case is queued for inspection and remains eligible for manual review.
 */
it("flags a possible mismatch without automatically retiring the test", () => {
  const [test] = discover(
    "ui/src/example.test.ts",
    'it("rejects an update",()=>expect(response.statusCode).toBe(200));',
  );
  reviewCases([test]);
  expect(test.quality).toBe("Needs review");
  expect(test.concerns[0]).toContain("disagree");
});

function example() {
  return discover(
    "ui/src/example.test.ts",
    `
    /**
     * @deprecated The old name contradicts its assertion.
     * @replacement keeps punctuation
     */
    it("removes punctuation",()=>expect(format("(1)")).toBe("(1)"));
    it("keeps punctuation",()=>expect(format(" (1) ")).toBe("(1)"));
  `,
  ).map((t, i) => ({ ...t, id: String(i), documentation: "written" }));
}

/**
 * @given A historical test points to its active replacement.
 * @when The review processes the declarations.
 * @then The historical entry remains in the report with its reason and replacement.
 */
it("keeps deprecated tests visible without treating them as evidence", () => {
  const tests = example();
  reviewCases(tests);
  expect(tests[0].replacementId).toBe("1");
  expect(tests[0].quality).toBe("Deprecated");
  const report = markdown({ tests, files: 1, warnings: [], rules: [] });
  expect(report).toContain("1 non-deprecated");
  expect(report).toContain("The old name contradicts its assertion.");
  expect(report).toContain("Replacement — [keeps punctuation]");
});

/**
 * @given A reviewed rule cites a specific test implementation.
 * @when Its source, lifecycle or requirement text changes.
 * @then The previous decision cannot establish coverage.
 */
it("invalidates stale evidence and excludes deprecated cases", () => {
  const tests = example();
  reviewCases(tests);
  const rule = {
    domain: "phones",
    sources: [{ changed: false }],
    rule: "Keep punctuation",
    candidates: ["0", "1"],
  };
  const ref = (t) => ({ id: t.id, check: fingerprint(t.code) });
  const decision = {
    domain: "phones",
    rule: fingerprint(rule.rule),
    status: "Covered",
    reason: "The expected result retains parentheses.",
    evidence: [ref(tests[1])],
  };
  const status = (d, r = rule) => {
    const row = { ...r };
    applyDecisions([row], tests, [d]);
    return row.status;
  };
  expect(status(decision)).toBe("Covered");
  expect(status({ ...decision, evidence: [ref(tests[0])] })).toBe("Needs review");
  expect(status(decision, { ...rule, rule: "Drop punctuation" })).toBe("Needs review");
  tests[1].code += " changed";
  expect(status(decision)).toBe("Needs review");
});

/**
 * @given A case asserts equality between identical expressions.
 * @when The static quality scan runs.
 * @then It asks for review without automatically deprecating the case.
 */
it("separates suspicious assertions from confirmed retirement", () => {
  const [test] = discover(
    "ui/src/example.test.ts",
    'it("compares",()=>expect(value).toBe(value));',
  );
  reviewCases([test]);
  expect(test.quality).toBe("Needs review");
  expect(test.concerns[0]).toContain("itself");
});

/**
 * @given A reviewed behavior cites an implementation file and an active test.
 * @when That file changes or disappears while the test stays the same.
 * @then The explorer withdraws the evidence and identifies the source needing review.
 */
it("invalidates decisions when the implementation changes or disappears", () => {
  const tests = example();
  const path = "review.mjs";
  const check = fingerprint(readFileSync(new URL(path, import.meta.url), "utf8"));
  function inspect(file, revision) {
    reviewCases(tests);
    const decision = {
      domain: "phones",
      statement: "Keep punctuation",
      rule: fingerprint("Keep punctuation"),
      status: "Covered",
      reason: "Parentheses survive.",
      sources: [{ path: file, line: 1, check: revision }],
      evidence: [{ id: "1", check: fingerprint(tests[1].code) }],
    };
    const [row] = readRequirements(import.meta.dirname, createHash("sha256"), [decision]);
    row.candidates = [];
    applyDecisions([row], tests, [decision]);
    return row;
  }
  expect(inspect(path, check).status).toBe("Covered");
  for (const row of [inspect(path, "old"), inspect("absent.mjs", check)]) {
    expect(row.status).toBe("Needs review");
    expect(row.evidence).toEqual([]);
    expect(row.sources[0].changed).toBe(true);
    expect(tests[1].reviews).toEqual([]);
  }
});
