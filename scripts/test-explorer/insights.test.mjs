import { expect, it } from "bun:test";

import { enrich, matchRequirements } from "./insights.mjs";
import { concepts, searchScore } from "./language.mjs";
import { summarize } from "./scenarios.mjs";

const sample = {
  id: "one",
  file: "ui/src/company-auth.test.ts",
  sourceFile: "ui/src/company-auth.test.ts",
  line: 20,
  module: "Authentication",
  layer: "UI · Unit",
  feature: "Employee sign in",
  title: "rejects an expired invitation",
  docs: {},
  steps: ["seedEmployee", "acceptInvitation"],
  assertions: ["expect(response.statusCode).toBe(401)"],
  params: [],
};

/**
 * @given The user asks about a denied invite with different words from the test title.
 * @when The search engine scores the invitation and an unrelated billing scenario.
 * @then Only the invitation matches the question.
 */
it("matches natural language variants without unrelated topics", () => {
  const query = "what happens when an expired invite is denied?";
  const rank = (text) =>
    searchScore(
      { index: text, title: text, terms: new Set(concepts(text)), focus: new Set(concepts(text)) },
      query,
      concepts(query),
    );
  expect(rank(sample.title)).toBeGreaterThan(0);
  expect(rank("charges for a subscription")).toBe(0);
});

/**
 * @given Two layers exercise invitations and one layer repeats a check in a second file.
 * @when The coverage matrix groups the three declarations.
 * @then It counts each layer separately and only suggests duplicates with matching checks.
 */
it("groups layers and differentiates different assertions", () => {
  const tests = [
    { ...sample },
    { ...sample, id: "two", sourceFile: "two.ts" },
    {
      ...sample,
      id: "three",
      sourceFile: "three.ts",
      layer: "Backend · Integration",
      assertions: ["expect(status).toBe(400)"],
    },
  ];
  const groups = enrich(tests);
  expect(groups).toHaveLength(1);
  expect(groups[0].layers).toEqual({ "UI · Unit": 2, "Backend · Integration": 1 });
  expect(tests[0].duplicates).toEqual(["two"]);
  expect(tests[2].duplicates).toEqual([]);
});

/**
 * @given A business rule mentions an expired invitation and another refers to overtime.
 * @when The catalog contains only an invitation refusal.
 * @then Only the first rule receives a candidate.
 */
it("keeps unmatched requirements visible", () => {
  const rules = matchRequirements(
    [
      { domain: "invitation", rule: "Reject expired invitations" },
      { domain: "overtime", rule: "Reject expired overtime requests" },
    ],
    [{ ...sample, behavior: "Invitations" }],
  );
  expect(rules.map((r) => r.candidates)).toEqual([["one"], []]);
});

/**
 * @given A historical test creates an employee and checks an HTTP refusal.
 * @when The explorer summarizes the source.
 * @then The setup, operation and status are identified without creating written notes.
 */
it("preserves the distinction between source evidence and authored scenarios", () => {
  const t = { ...sample };
  summarize(t, "derived");
  expect(t.summary.setup).toEqual(["seedEmployee"]);
  expect(t.summary.actions).toEqual(["acceptInvitation"]);
  expect(t.summary.checks[0]).toContain("401");
  expect(t.docs).toEqual({});
});
