import { readFileSync } from "node:fs";

export function fingerprint(source) {
  let hash = 2166136261;
  for (const c of source.replaceAll("\r\n", "\n"))
    hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function readDecisions(hash) {
  const text = readFileSync(new URL("./reviewed-rules.json", import.meta.url), "utf8");
  hash.update(text);
  return JSON.parse(text);
}

// An HTTP status alone is ambiguous for bulk operations and negative tests with setup.
const statusReviews = new Map([
  [
    "b1783d43aa0b19aa5f77",
    [
      "32d42dff",
      "HTTP 200 describes the batch. The item error names the last Owner, who survives, while the colleague is removed and exactly one deletion is audited.",
    ],
  ],
  [
    "11201a61d144522ac726",
    [
      "32d42dff",
      "The batch completes with an item-level refusal. The Owner stays active while the colleague’s change is saved.",
    ],
  ],
  [
    "803ab9c984de29af6dac",
    [
      "9565d40e",
      "The initial 201 creates the pending request. Invalid approval returns 400 or 422, leaves the request pending and creates no Company records.",
    ],
  ],
  [
    "97989b4ae52c30dbac82",
    [
      "4d4ea199",
      "The 201 creates a valid request. Linking its result to a different lead must then fail with a database foreign-key violation.",
    ],
  ],
  [
    "1e87633c23f5934126da",
    [
      "3085fda1",
      "The operator already has one open request for this Company. It is the second request that must return 409.",
    ],
  ],
  [
    "66b7becc917fb89d7e88",
    [
      "9dbb5013",
      "The output validator must let a 429 problem response pass through without replacing its status. The assertion checks the status, not every field of the response body.",
    ],
  ],
]);

function inconsistentOutcome(t) {
  const negative = /^(rejects|refuses|fails|returns fail|blocks|throws|denies)\b/i.test(t.title);
  const positive = /^(accepts|allows|succeeds|returns ok|admits)\b/i.test(t.title);
  const statuses = t.assertions.filter((a) => /\.statusCode\)\.toBe\(\d+\)$/.test(a));
  const results = t.assertions.filter((a) => /\.(ok|success)\)\.toBe\((true|false)\)$/.test(a));
  return (
    (statuses.length === 1 &&
      ((negative && /\(2\d\d\)$/.test(statuses[0])) ||
        (positive && /\([45]\d\d\)$/.test(statuses[0])))) ||
    (results.length === 1 &&
      ((negative && results[0].endsWith("(true)")) || (positive && results[0].endsWith("(false)"))))
  );
}

// Keep helper and conditional-run decisions tied to the complete reviewed file.
function inspectedContract(t) {
  if (t.documentation === "stale" || t.documentation === "missing") return;
  const statusReview = statusReviews.get(t.id);
  if (statusReview && t.sourceRevision === statusReview[0]) return statusReview[1];
  if (
    t.file === "backend/tests/integration/auth/password-change-gate.api.test.ts" &&
    t.sourceRevision === "24be9e9f" &&
    !t.assertions.length
  ) {
    if (t.code.includes("await expectNotGated("))
      return "The shared expectNotGated helper requires HTTP 200. The test would fail if the password gate blocked this read.";
    if (t.code.includes("await expectGated("))
      return "The shared expectGated helper checks both HTTP 403 and the password-change message. An unrelated refusal cannot satisfy the test.";
  }
  if (
    t.file === "backend/tests/integration/infra/database-lifecycle.test.ts" &&
    t.sourceRevision === "439bdf81"
  )
    return "A real query opens the pool. Recreating the database must finish without throwing or timing out. This checks successful recreation, not the internal order of calls.";
  if (
    t.file === "backend/tests/unit/test-infra/test-cluster-guard.test.ts" &&
    t.sourceRevision === "7d8ae4b6" &&
    !t.assertions.length
  )
    return "The awaited isolation guard must accept a test-only cluster. Its neighboring refusal tests protect the opposite direction.";
  if (t.file === "ui/tests/e2e/platform-disabled.spec.ts" && t.sourceRevision === "d99f697f")
    return "The disabled-build CI step explicitly sets VITE_ENABLE_PLATFORM_PORTAL=false. Three routes must show the missing-page heading and make zero API calls.";
  if (
    t.file === "backend/tests/unit/leads/leads.domain.test.ts" &&
    t.sourceRevision === "7320e5b0" &&
    t.title === "trims outer whitespace and preserves local phone formatting"
  )
    return "A local number must retain interior punctuation while losing surrounding spaces. Either removing punctuation or returning the untrimmed input fails this case.";
}

export function reviewCases(tests) {
  const byTitle = new Map();
  for (const t of tests) {
    const key = t.file + "\n" + t.title;
    byTitle.set(key, byTitle.has(key) ? null : t);
  }
  for (const t of tests) {
    t.reviews = [];
    t.concerns = [];
    const replacement = byTitle.get(t.file + "\n" + t.docs.replacement);
    if (t.docs.deprecated) {
      t.quality = "Deprecated";
      if (replacement && !replacement.docs.deprecated) t.replacementId = replacement.id;
      else t.concerns.push("No unique active replacement in this file.");
      continue;
    }
    if (["stale", "missing"].includes(t.documentation))
      t.concerns.push("Check the scenario against the current implementation.");
    if (
      t.flags.some((flag) => ["skip", "fixme", "todo", "only", "fails"].includes(flag)) ||
      /\btest\.(skip|fixme)\(/.test(t.code)
    )
      t.concerns.push("Check when the runner executes this case.");
    if (!t.assertions.length)
      t.concerns.push("Verify the helper or expected exception. No direct assertion was found.");
    if (t.assertions.some((a) => /^expect\(([\w.]+)\)\.to(?:Be|Equal|StrictEqual)\(\1\)$/.test(a)))
      t.concerns.push("An equality check compares an expression with itself.");
    if (t.assertions.some((a) => /^expect\((?:true|false|null|\d+)\)\.to/.test(a)))
      t.concerns.push(
        "An assertion receives a constant. Check that the production result matters.",
      );
    if (inconsistentOutcome(t))
      t.concerns.push(
        "The title and outcome appear to disagree. Check which operation the assertion describes.",
      );
    t.reviewNote = inspectedContract(t);
    if (t.reviewNote) t.concerns = [];
    t.quality = t.reviewNote ? "Reviewed" : t.concerns.length ? "Needs review" : "Screened";
  }
}

export function applyDecisions(rules, tests, decisions) {
  const byId = new Map(tests.map((t) => [t.id, t]));
  for (const rule of rules) {
    rule.evidence = [];
    rule.status = "Needs review";
    rule.reason = "No matching review for this version of the behavior.";
    if (!rule.sources?.length || rule.sources.some((s) => s.changed)) {
      rule.reason =
        "Implementation changed or is unavailable. Recheck the linked source before crediting tests.";
      continue;
    }
    const decision = decisions.find(
      (d) => d.domain === rule.domain && d.rule === fingerprint(rule.rule),
    );
    if (!decision) continue;
    const valid = decision.evidence.every((ref) => {
      const t = byId.get(ref.id);
      return (
        t && t.quality !== "Deprecated" && !t.concerns.length && fingerprint(t.code) === ref.check
      );
    });
    if (!valid || (["Covered", "Partial"].includes(decision.status) && !decision.evidence.length)) {
      rule.reason = "Cited evidence changed, was deprecated or is unavailable. Recheck the rule.";
      continue;
    }
    rule.status = decision.status;
    rule.reason = decision.reason;
    rule.evidence = decision.evidence.map((ref) => ref.id);
    rule.candidates = rule.candidates.filter((id) => !rule.evidence.includes(id));
    for (const id of rule.evidence) {
      const test = byId.get(id);
      test.quality = "Reviewed";
      test.reviews.push({
        title: rule.title + " · " + rule.rule,
        line: rule.line,
        url: rule.url,
        status: rule.status,
        reason: rule.reason,
      });
    }
  }
}

export function markdown({ tests, rules, files, warnings }) {
  const active = tests.filter((t) => t.quality !== "Deprecated");
  const rows = [
    "# Test quality and business coverage",
    "",
    "Generated from source. No test execution is implied. Screened entries have automated checks only. Reviewed entries were inspected against a contract or requirement. A partial decision does not establish the rest of the rule. Missing means no direct evidence was found in this review.",
    "",
    tests.length +
      " entries across " +
      files +
      " files. " +
      active.length +
      " non-deprecated entries. " +
      warnings.length +
      " discovery warnings.",
    "",
    ...warnings,
    "",
    "## Test quality by module",
    "",
    "| Module | Reviewed | Screened | Needs review | Deprecated |",
    "| --- | ---: | ---: | ---: | ---: |",
  ];
  for (const name of [...new Set(tests.map((t) => t.module))].sort()) {
    const group = tests.filter((t) => t.module === name);
    rows.push(
      "| " +
        name +
        " | " +
        ["Reviewed", "Screened", "Needs review", "Deprecated"]
          .map((state) => group.filter((t) => t.quality === state).length)
          .join(" | ") +
        " |",
    );
  }
  const link = (t) =>
    "[" +
    t.title.replaceAll("[", "\\[").replaceAll("]", "\\]") +
    "](http://127.0.0.1:4399/#" +
    t.id +
    ") — " +
    t.sourceFile +
    " line " +
    t.line;
  const lookup = new Map(tests.map((t) => [t.id, t]));
  rows.push("", "## Inspected test contracts", "");
  for (const t of tests.filter((t) => t.reviewNote))
    rows.push("- " + link(t), "  - " + t.reviewNote);
  for (const state of ["Deprecated", "Needs review"]) {
    const cases = tests.filter((t) => t.quality === state);
    rows.push("", "## " + state + " tests (" + cases.length + ")", "");
    for (const t of cases) {
      rows.push(
        "- " + link(t),
        "  - " + [t.docs.deprecated, ...t.concerns].filter(Boolean).join(" "),
      );
      if (t.replacementId) rows.push("  - Replacement — " + link(lookup.get(t.replacementId)));
    }
  }
  rows.push(
    "",
    "## Implemented behaviors",
    "",
    "This curated index covers selected UI and backend behaviors. Each decision depends on the linked implementation files and inspected tests. Keyword suggestions and planned flows are excluded.",
  );
  for (const state of ["Missing", "Needs review", "Partial", "Covered"]) {
    const group = rules.filter((r) => r.status === state);
    rows.push("", "### " + state + " (" + group.length + ")", "");
    for (const rule of group) {
      rows.push("- **" + rule.title + "** — " + rule.rule);
      rows.push("  - " + rule.reason);
      for (const source of rule.sources) {
        const target = source.path.startsWith("ui/")
          ? "../" + source.path.slice(3)
          : "../../" + source.path;
        rows.push(
          "  - [" +
            source.path +
            " L" +
            source.line +
            "](" +
            target +
            "#L" +
            source.line +
            ")" +
            (source.changed ? " (changed or missing)" : ""),
        );
      }
      for (const id of rule.evidence) rows.push("  - " + link(lookup.get(id)));
    }
  }
  return rows.join("\n") + "\n";
}
