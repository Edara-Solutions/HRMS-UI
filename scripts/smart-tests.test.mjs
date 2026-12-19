import { describe, expect, it } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import {
  buildCommands,
  changedPaths,
  importGraph,
  parseArgs,
  selectTests,
  setupFiles,
} from "./smart-tests.mjs";

// Git hooks export GIT_DIR, GIT_INDEX_FILE and friends; inherited, they would point these
// throwaway repositories at the real one, so the pre-push run would commit into it.
const isolatedGitEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
);

function repository(run) {
  const dir = mkdtempSync(join(tmpdir(), "edara-ui-smart-"));
  const git = (...args) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.invalid",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      { cwd: dir, stdio: "ignore", env: isolatedGitEnv },
    );
  const write = (file, text) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  };
  try {
    git("init", "-q");
    run({ dir, git, write });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const files = [
  "src/shared/lib/date.ts",
  "src/shared/lib/date.test.ts",
  "src/pages/people/people-page.tsx",
  "src/pages/people/people-page.test.tsx",
  "src/pages/jobs/jobs-page.tsx",
  "src/pages/jobs/jobs-page.test.tsx",
  "src/test/setup.ts",
  "src/shared/i18n/config.ts",
  "tests/e2e/foundation.spec.ts",
  "tests/e2e/people.spec.ts",
  "tests/e2e/platform-disabled.spec.ts",
];
const parents = new Map([
  [
    "src/shared/lib/date.ts",
    new Set(["src/shared/lib/date.test.ts", "src/pages/people/people-page.tsx"]),
  ],
  ["src/pages/people/people-page.tsx", new Set(["src/pages/people/people-page.test.tsx"])],
  ["src/pages/jobs/jobs-page.tsx", new Set(["src/pages/jobs/jobs-page.test.tsx"])],
  ["src/shared/i18n/config.ts", new Set(["src/test/setup.ts"])],
]);
const select = (paths, extra = {}) =>
  selectTests({ files, changed: new Set(paths), parents, ...extra });
const selectedNames = (result) => [...result.selected.keys()].sort();

describe("smart test selection", () => {
  /**
   * @given A shared util is imported by a page, and both have a unit test.
   * @when Only the util changes.
   * @then The util's test and the importing page's test run, and unrelated tests do not.
   */
  it("selects tests that transitively import a changed file", () => {
    const result = select(["src/shared/lib/date.ts"]);
    expect(selectedNames(result)).toEqual([
      "src/pages/people/people-page.test.tsx",
      "src/shared/lib/date.test.ts",
    ]);
    expect(result.full).toBeUndefined();
    expect(result.selected.get("src/pages/people/people-page.test.tsx")).toBe(
      "imports src/shared/lib/date.ts",
    );
  });

  /**
   * @given A change touches a test file and another change touches a source file no test reaches.
   * @when Tests are selected.
   * @then The edited test runs and the unreached source file is reported instead of selecting a job.
   */
  it("runs an edited test and reports source that no test reaches", () => {
    const result = select(["src/pages/jobs/jobs-page.test.tsx", "src/pages/people/orphan.ts"], {
      files: [...files, "src/pages/people/orphan.ts"],
    });
    expect(selectedNames(result)).toEqual(["src/pages/jobs/jobs-page.test.tsx"]);
    expect(result.unreached).toEqual(["src/pages/people/orphan.ts"]);
  });

  /**
   * @given Only documentation changed.
   * @when Tests are selected.
   * @then Nothing is selected and nothing is reported as unreached.
   */
  it("ignores files that cannot affect tests", () => {
    const result = select(["docs/architecture.md", "README.md"]);
    expect(result.selected.size).toBe(0);
    expect(result.unreached).toEqual([]);
  });

  /**
   * @given Package, lockfile, config, contract and pipeline files are shared inputs.
   * @when Any one of them changes.
   * @then Every unit and E2E test is selected with the shared input as the reason.
   * @reviewed 2a13c97e3e59e9d9d398b5b0
   */
  it.each([
    "package.json",
    "bun.lock",
    "tsconfig.app.json",
    "vite.config.ts",
    "bunfig.toml",
    "playwright.config.ts",
    "src/test/setup.ts",
    "contracts/openapi.company.json",
    "index.html",
    "scripts/run-e2e.mjs",
    ".github/workflows/ci.yml",
  ])("runs the full suite when %s changes", (path) => {
    const result = select([path]);
    expect(selectedNames(result)).toEqual(
      files.filter((file) => /\.(?:test|spec)\./.test(file)).sort(),
    );
    expect(result.full).toContain(path);
  });

  /**
   * @given A source file is deleted or moved, so its importers cannot be traced.
   * @when Tests are selected.
   * @then The full suite runs, but deleting a test file selects nothing extra.
   */
  it("runs the full suite for a deleted source file but not a deleted test", () => {
    const exists = (file) => !file.startsWith("src/pages/gone/");
    expect(select(["src/pages/gone/page.tsx"], { exists }).full).toContain(
      "src/pages/gone/page.tsx",
    );
    const removedTest = select(["src/pages/gone/page.test.tsx"], { exists });
    expect(removedTest.full).toBeUndefined();
    expect(removedTest.selected.size).toBe(0);
  });

  /**
   * @given Every unit test loads the i18n config through the `bun test` preload file.
   * @when That config changes.
   * @then All unit tests run but E2E specs do not.
   */
  it("runs every unit test when a dependency of the test setup changes", () => {
    const result = select(["src/shared/i18n/config.ts"]);
    expect(selectedNames(result)).toEqual([
      "src/pages/jobs/jobs-page.test.tsx",
      "src/pages/people/people-page.test.tsx",
      "src/shared/lib/date.test.ts",
    ]);
    expect(result.unreached).toEqual([]);
  });

  /**
   * @given A reviewed behavior links a page to a browser spec the import graph does not reach.
   * @when The page changes.
   * @then The linked spec runs as reviewed evidence and the page is not reported as unreached.
   */
  it("adds browser specs linked by a reviewed behavior", () => {
    const manifest = {
      behaviors: [
        {
          statement: "People can be added",
          files: ["src/pages/jobs/jobs-page.tsx", "tests/e2e/people.spec.ts"],
        },
      ],
    };
    const result = select(["src/pages/people/people-page.tsx", "src/pages/jobs/jobs-page.tsx"], {
      manifest,
    });
    expect(result.selected.get("tests/e2e/people.spec.ts")).toBe(
      "reviewed behavior: People can be added",
    );
    expect(result.unreached).toEqual([]);
  });

  /**
   * @given The base cannot be resolved.
   * @when Tests are selected with the forced full-suite reason.
   * @then Every test is selected with that reason.
   */
  it("runs everything when a full suite is forced", () => {
    const result = select([], { forceFull: 'base "abc" cannot be resolved' });
    expect(result.selected.size).toBe(6);
    expect(result.full).toBe('base "abc" cannot be resolved');
  });

  /**
   * @given bunfig.toml declares the test preload files.
   * @when The selection constant is compared with it.
   * @then They list the same files, so setup dependencies stay global for unit tests.
   */
  it("keeps the setup file list in step with bunfig.toml", () => {
    const config = readFileSync(join(process.cwd(), "bunfig.toml"), "utf8");
    const testSection = config.slice(config.indexOf("[test]"));
    const declared = [
      ...testSection.match(/preload\s*=\s*\[([^\]]*)\]/)[1].matchAll(/"\.\/([^"]+)"/g),
    ].map((match) => match[1]);
    expect(declared).toEqual(setupFiles);
  });
});

describe("smart test commands", () => {
  const all = (names) => new Map(names.map((name) => [name, "reason"]));

  /**
   * @given Two unit tests and one browser spec are selected out of a larger suite.
   * @when Commands are built for both kinds.
   * @then Unit tests share one bun run test call and the spec runs with the portal enabled.
   * @reviewed 78ed054a5aaf4dc9b7b08591
   */
  it("builds filtered unit and browser commands", () => {
    const commands = buildCommands({
      files,
      selected: all([
        "src/shared/lib/date.test.ts",
        "src/pages/jobs/jobs-page.test.tsx",
        "tests/e2e/people.spec.ts",
      ]),
    });
    expect(commands[0].args).toEqual([
      "run",
      "test",
      "./src/pages/jobs/jobs-page.test.tsx",
      "./src/shared/lib/date.test.ts",
    ]);
    expect(commands[1]).toEqual({
      args: ["run", "test:e2e", "--reporter=line", "tests[\\\\/]e2e[\\\\/]people\\.spec\\.ts$"],
      env: { VITE_ENABLE_PLATFORM_PORTAL: "true" },
    });
    expect(commands).toHaveLength(2);
  });

  /**
   * @given The Platform concealment spec is selected with another spec.
   * @when Browser commands are built for CI.
   * @then The spec runs separately with the portal disabled and the default reporter stays.
   */
  it("runs the disabled-portal spec in its own build", () => {
    const commands = buildCommands({
      files,
      only: "e2e",
      ci: true,
      selected: all(["tests/e2e/people.spec.ts", "tests/e2e/platform-disabled.spec.ts"]),
    });
    expect(commands.map((command) => command.env.VITE_ENABLE_PLATFORM_PORTAL)).toEqual([
      "true",
      "false",
    ]);
    expect(commands[1].args).toEqual([
      "run",
      "test:e2e",
      "tests[\\\\/]e2e[\\\\/]platform-disabled\\.spec\\.ts$",
    ]);
  });

  /**
   * @given Every test is selected.
   * @when Commands are built.
   * @then Unit tests run unfiltered, browser tests run unfiltered with the portal enabled, and the disabled spec follows alone.
   */
  it("uses plain commands when everything is selected", () => {
    const selected = all(files.filter((file) => /\.(?:test|spec)\./.test(file)));
    const commands = buildCommands({ files, selected, ci: true });
    expect(commands[0].args).toEqual(["run", "test"]);
    expect(commands[1].args).toEqual(["run", "test:e2e"]);
    expect(commands[2].env.VITE_ENABLE_PLATFORM_PORTAL).toBe("false");
  });

  /**
   * @given Unit and browser tests are selected.
   * @when The caller restricts the run to one kind.
   * @then Only that kind of command is produced.
   */
  it("honours --only", () => {
    const selected = all(["src/shared/lib/date.test.ts", "tests/e2e/people.spec.ts"]);
    expect(buildCommands({ files, selected, only: "unit" })).toHaveLength(1);
    expect(buildCommands({ files, selected, only: "e2e" })[0].args[1]).toBe("test:e2e");
  });

  /**
   * @given More unit tests are selected than one command should carry.
   * @when Commands are built.
   * @then The tests are split into batches of at most 60 files.
   */
  it("batches long unit test lists", () => {
    const many = Array.from({ length: 130 }, (_, i) => `src/gen/t${i}.test.ts`);
    const commands = buildCommands({ files: [...many, "src/x.test.ts"], selected: all(many) });
    expect(commands.map((command) => command.args.length - 2)).toEqual([60, 60, 10]);
  });

  /**
   * @given A selection with nothing in it.
   * @when Commands are built.
   * @then No command is produced.
   */
  it("produces no command for an empty selection", () => {
    expect(buildCommands({ files, selected: new Map() })).toEqual([]);
  });
});

describe("smart test arguments", () => {
  /**
   * @given CI sets the CI variable.
   * @when The script starts without a base.
   * @then It refuses, but a preview or a developer machine may omit the base.
   */
  it("requires a base in CI only", () => {
    expect(() => parseArgs([], { CI: "true" })).toThrow("--base");
    expect(parseArgs(["--preview"], { CI: "true" }).preview).toBe(true);
    expect(parseArgs([], {}).base).toBeUndefined();
    expect(parseArgs(["--base=origin/dev", "--only=e2e"], { CI: "true" })).toEqual({
      base: "origin/dev",
      only: "e2e",
      preview: false,
    });
  });

  /**
   * @given An argument that the script does not know.
   * @when Arguments are parsed.
   * @then The script rejects them rather than guessing.
   */
  it("rejects unknown arguments", () => {
    expect(() => parseArgs(["--only=lint"], {})).toThrow("Unknown argument");
    expect(() => parseArgs(["--base=a b"], {})).toThrow("Unknown argument");
  });
});

// Each case spawns a dozen git processes, which can exceed the default 5s on a loaded Windows host.
describe("smart test repository inspection", { timeout: 30_000 }, () => {
  /**
   * @given A branch has a committed change, plus an unstaged edit and an untracked file.
   * @when Changed paths are read against the base branch.
   * @then Committed and local edits appear, untracked files only when local changes are included, and bad bases yield null.
   */
  it("lists committed, local and untracked changes against a base", () =>
    repository(({ dir, git, write }) => {
      write("a.ts", "1");
      git("add", ".");
      git("commit", "-qm", "base");
      git("branch", "base");
      write("b.ts", "1");
      git("add", ".");
      git("commit", "-qm", "branch");
      write("a.ts", "2");
      write("c.ts", "1");
      expect([...changedPaths(dir, { base: "base", includeLocal: true })].sort()).toEqual([
        "a.ts",
        "b.ts",
        "c.ts",
      ]);
      expect([...changedPaths(dir, { base: "base", includeLocal: false })].sort()).toEqual([
        "a.ts",
        "b.ts",
      ]);
      expect(changedPaths(dir, { base: "missing", includeLocal: false })).toBeNull();
      expect(changedPaths(dir, { base: "0000000000000000000000000000000000000000" })).toBeNull();
    }));

  /**
   * @given Files import each other by alias, relative path, JSON assertion, dynamic import and vi.mock.
   * @when The import graph is built.
   * @then Each imported project file records its importers, while packages are ignored.
   * @reviewed 2b9fe1fc0c72db5ced64dbba
   */
  it("resolves aliases, assets, dynamic imports and mocks", () =>
    repository(({ dir, write }) => {
      write(
        "tsconfig.app.json",
        JSON.stringify({
          compilerOptions: {
            moduleResolution: "bundler",
            resolveJsonModule: true,
            paths: { "@/shared/*": ["./src/shared/*"] },
          },
        }),
      );
      write("src/shared/leaf.ts", "export const leaf = 1;");
      write("src/shared/lazy.ts", "export const lazy = 1;");
      write("src/shared/mocked.ts", "export const mocked = 1;");
      write("src/shared/style.css", "a{}");
      write("public/locales/en.json", "{}");
      write(
        "src/mid.ts",
        'import "./shared/style.css";\nimport { leaf } from "@/shared/leaf";\nexport const mid = leaf;',
      );
      write(
        "src/mid.test.ts",
        [
          'import { describe } from "bun:test";',
          'import { mid } from "./mid";',
          'import en from "../public/locales/en.json" with { type: "json" };',
          'vi.mock("./shared/mocked");',
          'const lazy = () => import("./shared/lazy");',
        ].join("\n"),
      );
      const graph = importGraph(dir, ["src/mid.ts", "src/mid.test.ts", "src/shared/leaf.ts"]);
      expect([...graph.get("src/shared/leaf.ts")]).toEqual(["src/mid.ts"]);
      expect([...graph.get("src/mid.ts")]).toEqual(["src/mid.test.ts"]);
      expect([...graph.get("src/shared/style.css")]).toEqual(["src/mid.ts"]);
      expect([...graph.get("public/locales/en.json")]).toEqual(["src/mid.test.ts"]);
      expect([...graph.get("src/shared/lazy.ts")]).toEqual(["src/mid.test.ts"]);
      expect([...graph.get("src/shared/mocked.ts")]).toEqual(["src/mid.test.ts"]);
      expect(graph.has("bun:test")).toBe(false);
    }));
});
