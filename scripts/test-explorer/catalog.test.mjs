import { describe, expect, it } from "bun:test";

import { discover } from "./catalog.mjs";

describe("Test explorer discovery", () => {
  /**
   * @given Paths represent sign-in, support, permissions, email and lead operations.
   * @when The parser groups tests by path.
   * @then Authority and support cases stay outside Authentication.
   */
  it("distinguishes authentication from delegated access, authority and email rendering", () => {
    const moduleOf = (file) => discover(file, 'it("example", () => {});')[0].module;
    expect(moduleOf("backend/tests/unit/company-auth/domain.test.ts")).toBe("Authentication");
    expect(moduleOf("backend/tests/integration/leads/lead-platform-authority.api.test.ts")).toBe(
      "Leads",
    );
    expect(moduleOf("backend/tests/unit/emails/password-reset.render.test.ts")).toBe("Email");
    expect(moduleOf("ui/tests/e2e/platform-access-sessions.spec.ts")).toBe("Delegated access");
    expect(moduleOf("ui/src/shared/auth/permissions.test.ts")).toBe("Access & permissions");
  });
  /**
   * @given Tests combine a portal, connection modes and response codes.
   * @when The parser expands nested data.
   * @then Every note includes the correct portal, mode and status.
   */
  it("fills scenario notes from the suite, each row and the surrounding loop", () => {
    const cases = discover(
      "ui/src/login.test.ts",
      `
      describe.each([{portal:"Company"}])("$portal", () => {
        for (const mode of ["online", "offline"]) {
          /** @given {{portal}} is {{mode}} and reports {{status}}. */
          it.each([{status:401},{status:429}])("reports $status", () => {});
        }
      });`,
    );
    expect(cases.map((t) => t.docs.given)).toEqual([
      "Company is online and reports 401.",
      "Company is online and reports 429.",
      "Company is offline and reports 401.",
      "Company is offline and reports 429.",
    ]);
  });
  /**
   * @given A test file has failing top-level setup and a nested suite.
   * @when The explorer parses the file.
   * @then It extracts the suite, scenario and assertion without executing setup.
   */
  it("extracts nested suites, notes and assertions without running setup", () => {
    const [entry] = discover(
      "ui/src/login.test.tsx",
      `
      throw Error("Never run test files");
      describe("Portal", () => describe("Login", () => {
        /**
         * @given A signed-out employee
         * @when Login fails
         * @then The form remains visible
         */
        it("keeps the form", () => expect(form).not.toBeNull());
      }));
    `,
    );
    expect(entry.feature).toBe("Portal › Login");
    expect(entry.docs.then).toBe("The form remains visible");
    expect(entry.assertions).toEqual(["expect(form).not.toBeNull()"]);
    expect(entry.line).toBe(9);
  });
  /**
   * @given A table of portals wraps a loop over actions.
   * @when The explorer expands both inputs.
   * @then Each portal and action pair has its own entry.
   */
  it("expands each row and loop iteration into a separate case", () => {
    const cases = discover(
      "backend/tests/unit/auth/login.test.ts",
      `
      const rows = [{ tier: "Company" }, { tier: "Platform" }] as const;
      describe.each(rows)("$tier", () => {
        for (const mode of ["read", "write"]) {
          it(\`allows \${mode}\`, () => {});
        }
      });
    `,
    );
    expect(cases.map((t) => t.feature + " " + t.title)).toEqual([
      "Company allows read",
      "Company allows write",
      "Platform allows read",
      "Platform allows write",
    ]);
  });
  /**
   * @given A runtime function supplies rows beside a skipped test.
   * @when Discovery cannot resolve the table.
   * @then The dynamic entry and the skipped case remain visible.
   */
  it("reports unresolved tables and keeps skipped tests visible", () => {
    const cases = discover(
      "ui/src/example.test.ts",
      `
      it.each(getRows())("case %s", () => {});
      it.skip("pending", () => {});
    `,
    );
    expect(cases[0].dynamic).toBe(true);
    expect(cases[1].flags).toEqual(["skip"]);
  });
  /**
   * @given An integration file registers an external suite.
   * @when The parser follows the helper.
   * @then The result keeps the integration layer and points to the helper source.
   */
  it("uses the shared helper's source location and the registering file's layer", () => {
    const helpers = new Map([
      [
        "describeExample",
        {
          file: "backend/tests/helpers/example.ts",
          text: 'export const describeExample = (subject) => { describe(subject.name, () => { it("checks access", () => {}); }); };',
        },
      ],
    ]);
    const [entry] = discover(
      "backend/tests/integration/auth/example.test.ts",
      'describeExample({name:"Portal"});',
      helpers,
    );
    expect(entry.sourceFile).toBe("backend/tests/helpers/example.ts");
    expect(entry.feature).toBe("Portal");
    expect(entry.layer).toBe("Backend · Integration");
  });
});
