/**
 * Smart tests: run only the tests a change can affect.
 *
 * Changed files are compared with the merge-base of `--base` and HEAD. The TypeScript import
 * graph maps each changed file to the unit and E2E tests that reach it, and the reviewed
 * behaviors in docs/test-coverage.json add sibling evidence. Shared configuration (see
 * `globalInput`), deletions and test setup dependencies select a full suite instead.
 *
 * Usage: bun scripts/smart-tests.mjs [--base=<ref>] [--only=unit|e2e] [--preview]
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import ts from "typescript";

const slash = (path) => path.replaceAll("\\", "/");
const codeFile = /\.[cm]?[jt]sx?$/;
const testFile = /\.(?:spec|test)\.[cm]?[jt]sx?$/;
const disabledSpec = /(?:^|\/)platform-disabled\.spec\.ts$/;
// Paths whose change can alter any test: configuration, dependencies, contracts and the pipeline.
const globalInput =
  /^(?:package(?:-lock)?\.json$|bun\.lockb?$|(?:bunfig|tsconfig|vite|playwright)\.[^/]*$|index\.html$|src\/test\/setup\.ts$|contracts\/openapi[^/]*$|scripts\/run-e2e\.mjs$|\.github\/)/;
// Directories whose files are indexed, imported by tests, or served to the browser under test.
const sourceScope = /^(?:src|public|tests|scripts|contracts\/generated)\//;
const inventoryDirs = ["src", "tests", "scripts", "contracts/generated"];
// Keep in step with `test.preload` in bunfig.toml (a unit test guards this).
export const setupFiles = ["src/test/setup.ts"];
const batchSize = 60;

// `bun test` treats a bare argument as a substring filter; a `./` prefix selects that exact path.
const exactPath = (file) => `./${file}`;

const isE2e = (file) => file.startsWith("tests/e2e/");

// Every git call names its repository through cwd; inherited GIT_DIR and friends (set while a
// git hook runs) would silently redirect it to another repository.
const gitEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
);

function git(dir, ...args) {
  return execFileSync("git", args, {
    cwd: dir,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    env: gitEnv,
  })
    .split("\0")
    .filter(Boolean);
}

/**
 * Lists paths changed since the merge-base of `base` and HEAD, or since HEAD when no base is
 * given. `includeLocal` adds untracked files, which exist only on a developer machine.
 * Returns null when the base cannot be resolved (missing, all zeros, shallow clone).
 */
export function changedPaths(dir, { base, includeLocal }) {
  let revision = "HEAD";
  if (base) {
    if (/^0+$/.test(base)) return null;
    try {
      revision = execFileSync("git", ["merge-base", "--", base, "HEAD"], {
        cwd: dir,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        env: gitEnv,
      }).trim();
    } catch {
      return null;
    }
    if (!revision) return null;
  }
  const paths = git(dir, "diff", "--name-only", "--no-renames", "-z", revision, "--");
  if (includeLocal) paths.push(...git(dir, "ls-files", "--others", "--exclude-standard", "-z"));
  return new Set(paths);
}

function specifiers(text) {
  const found = ts.preProcessFile(text, true, true).importedFiles.map((entry) => entry.fileName);
  for (const match of text.matchAll(/\bvi\.(?:mock|doMock|importActual)\(\s*["']([^"']+)["']/g))
    found.push(match[1]);
  return found;
}

const candidates = ["", ".ts", ".tsx", ".js", ".mjs", ".json", "/index.ts", "/index.tsx"];
function resolveFallback(from, specifier) {
  // TypeScript skips JavaScript, stylesheets and other assets that tests still load.
  const base = resolve(dirname(from), specifier);
  return candidates
    .map((suffix) => base + suffix)
    .find((path) => existsSync(path) && statSync(path).isFile());
}

/**
 * Maps each imported file to the set of files that import it. Resolves the tsconfig.app.json
 * path aliases, `import()`, JSON imports and `vi.mock()` targets.
 */
export function importGraph(dir, files) {
  const configPath = join(dir, "tsconfig.app.json");
  const { config, error } = ts.readConfigFile(configPath, ts.sys.readFile);
  if (error) throw new Error(`Cannot read ${configPath}`);
  const { options } = ts.convertCompilerOptionsFromJson(config.compilerOptions, dir);
  options.pathsBasePath = dir;
  const cache = ts.createModuleResolutionCache(dir, (name) => name, options);
  const parents = new Map();
  for (const file of files) {
    if (!codeFile.test(file)) continue;
    const path = join(dir, file);
    for (const specifier of specifiers(readFileSync(path, "utf8"))) {
      if (!specifier.startsWith(".") && !specifier.startsWith("@/")) continue;
      const resolved = ts.resolveModuleName(specifier, path, options, ts.sys, cache).resolvedModule;
      const target =
        resolved && !resolved.isExternalLibraryImport
          ? resolved.resolvedFileName
          : specifier.startsWith(".")
            ? resolveFallback(path, specifier)
            : undefined;
      if (!target || target.includes("node_modules")) continue;
      const key = slash(relative(dir, target));
      if (key.startsWith("..")) continue;
      if (!parents.has(key)) parents.set(key, new Set());
      parents.get(key).add(file);
    }
  }
  return parents;
}

function dependenciesOf(roots, parents) {
  const children = new Map();
  for (const [child, importers] of parents)
    for (const importer of importers) {
      if (!children.has(importer)) children.set(importer, []);
      children.get(importer).push(child);
    }
  const seen = new Set(roots);
  for (const file of seen) for (const child of children.get(file) ?? []) seen.add(child);
  return seen;
}

/** Walks importers upward and returns every file that transitively imports `start`. */
function importersOf(start, parents) {
  const seen = new Set([start]);
  for (const file of seen) for (const parent of parents.get(file) ?? []) seen.add(parent);
  seen.delete(start);
  return seen;
}

/** Returns the reason a change forces the whole suite, or undefined. */
export function fullSuiteReason(changed, exists) {
  for (const file of [...changed].sort()) {
    if (globalInput.test(file)) return `shared input changed: ${file}`;
    if (sourceScope.test(file) && !testFile.test(file) && !exists(file))
      return `deleted or moved: ${file}`;
  }
  return undefined;
}

/**
 * Selects tests for a change set.
 * - `files`: tracked code files under src, tests, scripts and contracts/generated.
 * - `parents`: import graph from `importGraph`; may be empty when a full run is certain.
 * - `manifest`: docs/test-coverage.json, whose behaviors link source files to tests.
 * Returns the selected tests with reasons, a `full` reason when everything was selected, and
 * the changed source files that no test reaches.
 */
export function selectTests({
  files,
  changed,
  parents,
  manifest = { behaviors: [] },
  exists = (file) => files.includes(file),
  setup = setupFiles,
  forceFull,
}) {
  const tests = files.filter((file) => testFile.test(file));
  const selected = new Map();
  const full = forceFull ?? fullSuiteReason(changed, exists);
  if (full) {
    for (const file of tests) selected.set(file, `full suite: ${full}`);
    return { selected, full, unreached: [] };
  }

  const reached = new Set();
  const alive = [...changed].filter((file) => exists(file) || files.includes(file)).sort();
  const closure = dependenciesOf(setup, parents);
  for (const file of alive) {
    if (testFile.test(file)) {
      if (tests.includes(file)) selected.set(file, "edited test");
      reached.add(file);
      continue;
    }
    if (closure.has(file)) {
      for (const test of tests)
        if (!isE2e(test) && !selected.has(test)) selected.set(test, `test setup uses ${file}`);
      reached.add(file);
    }
    for (const importer of importersOf(file, parents)) {
      if (!tests.includes(importer)) continue;
      reached.add(file);
      if (!selected.has(importer)) selected.set(importer, `imports ${file}`);
    }
  }

  for (const behavior of manifest.behaviors) {
    const touched = behavior.files.filter((file) => changed.has(file));
    if (!touched.length) continue;
    for (const file of touched) reached.add(file);
    for (const file of behavior.files)
      if (tests.includes(file) && !selected.has(file))
        selected.set(file, `reviewed behavior: ${behavior.statement}`);
  }

  const unreached = alive.filter(
    (file) => sourceScope.test(file) && !testFile.test(file) && !reached.has(file),
  );
  return { selected, full: undefined, unreached };
}

const quote = (file) =>
  `${file.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&").replaceAll("/", "[\\\\/]")}$`;

/**
 * Turns a selection into commands. Unit tests go to `bun run test`; E2E specs go to
 * `bun run test:e2e` once with the Platform portal enabled and once with it disabled.
 */
export function buildCommands({ files, selected, only, ci = false }) {
  const commands = [];
  const chosen = (predicate) => [...selected.keys()].filter(predicate).sort();
  const tests = files.filter((file) => testFile.test(file));
  if (only !== "e2e") {
    const all = tests.filter((file) => !isE2e(file));
    const units = chosen((file) => !isE2e(file));
    if (units.length === all.length && units.length) commands.push({ args: ["run", "test"] });
    else
      for (let i = 0; i < units.length; i += batchSize)
        commands.push({ args: ["run", "test", ...units.slice(i, i + batchSize).map(exactPath)] });
  }
  if (only !== "unit") {
    const all = tests.filter(isE2e);
    const specs = chosen(isE2e);
    const reporter = ci ? [] : ["--reporter=line"];
    const enabled = specs.filter((file) => !disabledSpec.test(file));
    const disabled = specs.filter((file) => disabledSpec.test(file));
    const run = (list, portal) => ({
      args: ["run", "test:e2e", ...reporter, ...list.map(quote)],
      env: { VITE_ENABLE_PLATFORM_PORTAL: portal },
    });
    // Selecting every spec means a plain run, as the full suite did before smart selection.
    if (specs.length && specs.length === all.length) commands.push(run([], "true"));
    else if (enabled.length) commands.push(run(enabled, "true"));
    if (disabled.length) commands.push(run(disabled, "false"));
  }
  return commands;
}

export function parseArgs(argv, env = process.env) {
  const options = { preview: false, only: undefined, base: undefined };
  for (const arg of argv) {
    if (arg === "--preview") options.preview = true;
    else if (/^--only=(?:unit|e2e)$/.test(arg)) options.only = arg.slice(7);
    else if (/^--base=[\w./^~@{}-]+$/.test(arg)) options.base = arg.slice(7);
    else
      throw new Error(
        `Unknown argument ${arg}. Usage: smart-tests.mjs [--base=<ref>] [--only=unit|e2e] [--preview]`,
      );
  }
  if (env.CI && !options.base && !options.preview)
    throw new Error("--base=<ref-or-sha> is required in CI.");
  return options;
}

function inventory(dir) {
  return git(
    dir,
    "ls-files",
    "--cached",
    "--others",
    "--exclude-standard",
    "-z",
    "--",
    ...inventoryDirs,
  ).filter((file) => codeFile.test(file) && existsSync(join(dir, file)));
}

function describeSelection(selected, preview) {
  const rows = [...selected].sort(([a], [b]) => a.localeCompare(b));
  if (preview || rows.length <= 25)
    for (const [file, reason] of rows) console.log(`  ${file} — ${reason}`);
  else console.log("  Use --preview to list every file and reason.");
}

export function main(argv = process.argv.slice(2), dir = process.cwd()) {
  const { preview, only, base } = parseArgs(argv);
  const ci = Boolean(process.env.CI);
  const files = inventory(dir);
  const found = changedPaths(dir, { base, includeLocal: !ci });
  const changed = found ?? new Set();
  const forceFull = found ? undefined : `base "${base}" cannot be resolved`;
  if (!found) console.warn(`::warning::Cannot resolve base "${base}"; running the full suite.`);
  const exists = (file) => existsSync(join(dir, file));
  const forced = forceFull ?? fullSuiteReason(changed, exists);
  const parents = forced ? new Map() : importGraph(dir, files);
  const manifest = JSON.parse(readFileSync(join(dir, "docs/test-coverage.json"), "utf8"));
  const { selected, full, unreached } = selectTests({
    files,
    changed,
    parents,
    manifest,
    exists,
    forceFull,
  });
  for (const file of [...selected.keys()])
    if ((only === "unit" && isE2e(file)) || (only === "e2e" && !isE2e(file))) selected.delete(file);
  const where = only ?? "unit and e2e";
  console.log(
    `smart tests (${where}) · ${changed.size} changed paths · ${selected.size} selected test files`,
  );
  if (full) console.log(`  Running the full suite — ${full}`);
  else if (selected.size) describeSelection(selected, preview);
  for (const file of unreached) console.log(`  No test reaches ${file}`);
  const commands = buildCommands({ files, selected, only, ci });
  if (!commands.length) {
    console.log("No affected tests");
    return 0;
  }
  if (preview) {
    for (const { args, env } of commands)
      console.log(
        `  would run: ${env ? `VITE_ENABLE_PLATFORM_PORTAL=${env.VITE_ENABLE_PLATFORM_PORTAL} ` : ""}bun ${args.slice(0, 6).join(" ")}${args.length > 6 ? " …" : ""}`,
      );
    console.log("Preview only. No tests ran.");
    return 0;
  }
  const failures = [];
  for (const { args, env } of commands) {
    const label = `bun ${args.slice(0, 3).join(" ")}`;
    console.log(`\nRunning ${label}${args.length > 3 ? ` (${args.length - 2} filters)` : ""}`);
    const result = spawnSync("bun", args, {
      cwd: dir,
      stdio: "inherit",
      windowsHide: true,
      env: { ...process.env, ...env },
    });
    if (result.error) console.error(result.error.message);
    if (result.status !== 0) failures.push(label);
  }
  if (failures.length) {
    console.error(`\nFailed: ${failures.join(", ")}`);
    return 1;
  }
  console.log("\nAll selected test commands passed.");
  return 0;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
