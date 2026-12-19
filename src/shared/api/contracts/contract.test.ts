// @vitest-environment node

import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const contractsDir = join(here, "..", "..", "..", "..", "contracts");

const readContract = (name: string): string => readFileSync(join(contractsDir, name), "utf-8");

describe("vendored OpenAPI contract", () => {
  /**
   * @given The vendored snapshot has a producer file.
   * @when The test reads the producer commit.
   * @then It is a 40-character lowercase hexadecimal commit ID.
   */
  it("records a valid producing backend commit", () => {
    const commit = readContract("PRODUCING_COMMIT").trim();
    expect(commit).toMatch(/^[0-9a-f]{40}$/);
  });

  // `openapi:check` owns the well-formedness rule; this only pins that a branch was recorded.
  /**
   * @given The snapshot records the backend ref.
   * @when The test reads the producing ref.
   * @then The ref is nonempty and differs from HEAD.
   */
  it("records the backend branch the snapshot tracks, not a detached HEAD", () => {
    const ref = readContract("PRODUCING_REF").trim();
    expect(ref).not.toBe("");
    expect(ref).not.toBe("HEAD");
  });

  /**
   * @given Each authenticated portal exposes an audit trail.
   * @when The test reads the vendored routes.
   * @then The Company and Platform audit routes both exist.
   */
  it("exposes both Audit Trail canonical routes the Admin Portal depends on", () => {
    const doc = JSON.parse(readContract("openapi.json")) as {
      paths: Record<string, unknown>;
    };
    expect(doc.paths).toHaveProperty("/api/v1/platform/audit-trail");
    expect(doc.paths).toHaveProperty("/api/v1/company/audit-trail");
  });

  /**
   * @given The snapshot contains the shared error schema.
   * @when The test inspects its fields.
   * @then The schema requires detail and omits the legacy error field.
   */
  it("locks the ErrorEnvelope wire form without the legacy `error` field", () => {
    const doc = JSON.parse(readContract("openapi.json")) as {
      components: {
        schemas: Record<string, { required?: string[]; properties?: Record<string, unknown> }>;
      };
    };
    const envelope = doc.components.schemas.ErrorEnvelope;
    expect(envelope).toBeDefined();
    expect(envelope.required).not.toContain("error");
    expect(envelope.properties).not.toHaveProperty("error");
    expect(envelope.required).toContain("detail");
  });
});
