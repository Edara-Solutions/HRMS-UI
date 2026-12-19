import { expect, it } from "bun:test";

import { inspect, statusOf } from "../test-documentation.mjs";

const example = (code) => inspect("tests/unit/example.test.ts", code)[0];
const notes =
  "/**\n * @given A saved branch.\n * @when It is removed.\n * @then The API responds with 204.\n */\n";
const original = 'it("deletes the branch",()=>expect(response.status).toBe(204));';
const changed = original.replace("204", "404");

/**
 * @given A historical test and a new test have no notes.
 * @when The gate checks both declarations and a modified historical assertion.
 * @then Only the exact historical declaration may use the source-derived explanation.
 */
it("requires notes for new tests and flags edits to historical cases", () => {
  const test = example(original);
  const baseline = new Map([[test.id, test.hash]]);
  expect(statusOf(test, new Map())).toBe("missing");
  expect(statusOf(test, baseline)).toBe("derived");
  expect(statusOf(example(changed), baseline)).toBe("stale");
});

/**
 * @given A documented response code changes from 204 to 404.
 * @when The author leaves the scenario untouched and then corrects the expected status.
 * @then Only the corrected scenario passes the documentation check.
 */
it("catches stale written scenarios and accepts corrected text", () => {
  const before = example(notes + original);
  expect(statusOf(example(notes + changed), new Map(), before)).toBe("stale");
  expect(statusOf(example(notes.replace("204", "404") + changed), new Map(), before)).toBe(
    "written",
  );
});

/**
 * @given An imported alias declares a table of cases.
 * @when A row changes but the body stays the same.
 * @then The fingerprint changes and the documentation requires review.
 * @reviewed 588bd9fe692736591e46dbf1
 */
it("checks table inputs and imported aliases", () => {
  const text =
    'import {it as check} from "bun:test";\n' + notes + 'check.each([1,2])("item %i", () => {});';
  expect(statusOf(example(text.replace("[1,2]", "[1,3]")), new Map(), example(text))).toBe("stale");
});
