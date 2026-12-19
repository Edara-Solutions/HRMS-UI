import { afterEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { assertNoRetiredBundleMarkers, inspectPublicBundle } from "./check-audience-boundaries.mjs";

const directories = [];
afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});
function assets(source) {
  const directory = mkdtempSync(join(tmpdir(), "hrms-bundle-gate-"));
  directories.push(directory);
  writeFileSync(join(directory, "platform-lazy.js"), source);
  return directory;
}
describe("production retired surface gate", () => {
  /**
   * @given The public plans entry imports a chunk containing a Company operation.
   * @when The bundle check reads operation markers from the generated contracts.
   * @then It identifies the imported chunk as a private contract leak.
   */
  it("finds a generated Company operation in a public dependency", () => {
    const directory = assets('const key = "GET /api/v1/company/jobs";');
    writeFileSync(
      join(directory, "plans.js"),
      'import "./platform-lazy.js"; const title = "Clear plans that grow with your team";',
    );
    expect(() => inspectPublicBundle(directory)).toThrow(
      "Public route bundle contains a non-public generated contract: platform-lazy.js",
    );
  });

  it("checks a lazy authenticated chunk, not only the public entry", () => {
    expect(() => assertNoRetiredBundleMarkers(assets('fetch("/api/v1/users")'))).toThrow(
      "platform-lazy.js",
    );
  });
  /**
   * @given A built public bundle contains one retired runtime marker: hrms-auth, hrms-prefs, isPlatformAdmin or generated/internal.
   * @when The bundle is checked for retired markers.
   * @then The check throws a retired-runtime error for each marker.
   */
  it.each(["hrms-auth", "hrms-prefs", "isPlatformAdmin", "generated/internal"])(
    "rejects emitted %s",
    (marker) => {
      expect(() => assertNoRetiredBundleMarkers(assets(`const value = "${marker}"`))).toThrow(
        "retired runtime",
      );
    },
  );
  it("preserves supported audience operations and historical wire event constants", () => {
    expect(() =>
      assertNoRetiredBundleMarkers(
        assets(
          '"GET /api/v1/platform/users"; "GET /api/v1/company/users"; "platform_admin.session.started";',
        ),
      ),
    ).not.toThrow();
  });
});
