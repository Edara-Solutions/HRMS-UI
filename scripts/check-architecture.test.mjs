import { describe, expect, it } from "bun:test";

import { compare, entries, inspect } from "./check-architecture.mjs";

describe("architecture baseline", () => {
  /**
   * @given A slice derives a response type and branches on the returned value.
   * @when The advisory report inspects that file.
   * @then It records the lookup and function location without blocking the slice.
   */
  it("reports schema lookups and branch locations without blocking", () => {
    const report = { functions: [], shapes: new Map(), lookups: new Map() };
    const file = "src/pages/company/jobs/api/jobs.ts";
    const findings = inspect(
      file,
      `
      type Job = z.output<typeof operations.job.responses["200"]>;
      function title(job: Job) { return job.active ? job.name : ""; }
    `,
      report,
    );
    expect(findings).toEqual([]);
    expect(report.lookups.get(file)).toBe(1);
    expect(report.functions).toEqual([{ file, name: "title", line: 3, branches: 1 }]);
  });

  /**
   * @given One legacy dependency remains in a source file.
   * @when It moves down a line, appears twice or is removed.
   * @then Line changes are harmless, extra uses fail and obsolete entries must be removed.
   */
  it("tracks repeated violations independently of line numbers", () => {
    const file = "src/pages/jobs/ui/jobs.tsx";
    const source = 'fetch("/jobs");';
    const original = entries(inspect(file, source));
    const baseline = [...original.keys()];
    expect(baseline).toHaveLength(1);
    expect(compare(entries(inspect(file, "\n" + source)), baseline, original)).toEqual([]);
    expect(compare(entries(inspect(file, source + source)), baseline, original)).toEqual([
      expect.stringContaining("#2"),
    ]);
    expect(compare(new Map(), baseline, original)).toEqual([
      expect.stringContaining("Remove resolved"),
    ]);
    expect(compare(new Map(), [], original)).toEqual([]);
  });
  /**
   * @given A contributor edits the baseline and changes the offending path.
   * @when The changed baseline is checked against the original entries.
   * @then Neither an equally sized replacement nor duplicate rows are accepted.
   */
  it("rejects new exemptions even when the total stays constant", () => {
    const previous = new Set(["old"]);
    expect(compare(new Map([["new", 1]]), ["new"], previous)).toEqual([
      expect.stringContaining("Baseline growth"),
    ]);
    expect(compare(new Map([["old", 1]]), ["old", "old"], previous)).toEqual([
      expect.stringContaining("Duplicate"),
    ]);
  });
  /**
   * @given A production file uses a generic name.
   * @when The scanner inspects the file and a descriptive sibling.
   * @then Only the generic name needs remediation.
   */
  it("prefers descriptive filenames", () => {
    expect(inspect("src/shared/utils.ts", "")[0].key).toContain("generic-filename");
    expect(inspect("src/shared/format-date.ts", "")).toEqual([]);
  });
});

describe("UI contract ownership", () => {
  /**
   * @given A page references generated operations by alias and relative path.
   * @when The scanner sees type-only, lazy and re-exported dependencies.
   * @then All three are rejected in the page and allowed inside shared infrastructure.
   */
  it("restricts generated module access to shared infrastructure", () => {
    const source = `
      import type { Request } from "@/generated/company/read";
      export { operation } from "../../../contracts/generated/platform/list";
      const loader = import("@/generated/public/plans");
    `;
    const findings = inspect("src/pages/jobs/jobs.ts", source);
    expect(findings).toHaveLength(3);
    expect(findings.every((f) => f.key.startsWith("generated-outside-shared"))).toBe(true);
    expect(inspect("src/shared/api/jobs.ts", source)).toEqual([]);
  });
  /**
   * @given A view aliases a transport call and makes two different requests.
   * @when The same code is checked in the view and in the owning API adapter.
   * @then The two operations are distinct findings only in the view.
   */
  it("distinguishes request targets and ignores comments", () => {
    const source = `
      import { requestCompanyOperation as read } from "@/shared/api";
      read(operations.job, {});
      read(operations.profile, {});
      // fetch("/health");
    `;
    const findings = inspect("src/pages/company/jobs/ui/jobs.tsx", source);
    expect(findings).toHaveLength(2);
    expect(findings[0].key).toContain("requestCompanyOperation operations.job");
    expect(findings[1].key).toContain("requestCompanyOperation operations.profile");
    expect(inspect("src/pages/company/jobs/api/jobs.ts", source)).toEqual([]);
  });
  /**
   * @given A feature bypasses the shared transport.
   * @when It imports ky or calls browser fetch directly.
   * @then Each direct client use is reported.
   */
  it("keeps raw HTTP clients in shared", () => {
    const findings = inspect(
      "src/features/jobs/api/jobs.ts",
      'import ky from "ky"; window.fetch("/jobs");',
    );
    expect(findings).toHaveLength(2);
    expect(findings.every((f) => f.key.startsWith("raw-client"))).toBe(true);
  });
});
