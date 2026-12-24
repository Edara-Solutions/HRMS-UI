import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";

const escapePattern = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Playwright is expected to pass twice, once per language project.
const RESULT_RULES = {
  bun: {
    summary: /^\s*(\d+) pass\b/m,
    expected: 1,
    // Bun exits with an error when the name filter selects nothing.
    unmatched: /^error: regex ".*" matched 0 tests\b/m,
  },
  playwright: { summary: /^\s*(\d+) passed\b/m, expected: 2 },
};
export function plan(test) {
  const [repo, ...parts] = test.file.split("/");
  const file = parts.join("/");
  if (
    !/^(ui|backend)$/.test(repo) ||
    !/^(src|scripts|tests)\/[\w./-]+$/.test(file) ||
    file.includes("..") ||
    !test.runnerName
  )
    throw new Error("Unsupported test source");
  const name = escapePattern(test.runnerName);
  const exact = "^" + name + "$";
  if (file.startsWith("tests/integration/")) {
    return {
      repo,
      bin: "bun",
      args: ["run", "test:int"],
      env: { EXPLORER_INTEGRATION_FILE: file, EXPLORER_INTEGRATION_PATTERN: exact },
      kind: "bun",
    };
  }
  if (file.startsWith("tests/e2e/")) {
    return {
      repo,
      bin: process.execPath,
      args: [
        "node_modules/@playwright/test/cli.js",
        "test",
        escapePattern(file).replaceAll("/", String.raw`[\\/]`) + "$",
        "--grep",
        "(?:^| )" + name + "$",
        "--workers=1",
        "--timeout=120000",
        "--reporter=line",
      ],
      env: {
        PLAYWRIGHT_USE_WEB_SERVER: "1",
        PLAYWRIGHT_BASE_URL: "http://127.0.0.1:3000",
        VITE_ENABLE_PLATFORM_PORTAL: file.endsWith("platform-disabled.spec.ts") ? "false" : "true",
      },
      kind: "playwright",
    };
  }
  const isTooling =
    file.startsWith("tests/integration-runner/") ||
    (repo === "backend" && file.startsWith("scripts/"));
  // Only the backend unit suites read their isolated database settings from .env.test.
  const envFile = repo === "backend" && !isTooling ? ["--env-file=.env.test"] : [];
  const isolate = isTooling ? [] : ["--isolate"];
  return {
    repo,
    bin: "bun",
    args: [...envFile, "test", ...isolate, `./${file}`, "--test-name-pattern", exact],
    kind: "bun",
  };
}

export function outcome(kind, code, raw) {
  const log = stripVTControlCharacters(raw).replace(/^\[w\d+\]\s*/gm, "");
  const { summary, expected, unmatched } = RESULT_RULES[kind];
  if (unmatched?.test(log)) return "no result";
  if (code !== 0) return "failed";
  const count = Number(summary.exec(log)?.[1] ?? 0);
  if (!count) return "no result";
  return count === expected ? "passed" : "unexpected count";
}

function execute(root, test) {
  const { repo, bin, args, env, kind } = plan(test);
  return new Promise((resolve) => {
    const child = spawn(bin, args, {
      cwd: join(root, repo),
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NO_COLOR: "1", ...env },
    });
    let output = "";
    const collect = (chunk) => {
      output = (output + chunk).slice(-16000);
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    child.on("error", (error) => collect(error.message));
    child.on("close", (code) => {
      const status = outcome(kind, code, output);
      const message = stripVTControlCharacters(output)
        .replace(
          /(bearer\s+|(?:password|secret|token|authorization|cookie)\s*[:=]\s*)[^\s,]+/gi,
          "$1[redacted]",
        )
        .replace(/(\w+:\/\/)[^/\s]+@/g, "$1[redacted]@")
        .slice(-3500);
      resolve({ status, code, message: status === "passed" ? "" : message });
    });
  });
}

export function selection(tests, ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 20 || new Set(ids).size !== ids.length)
    throw new Error("Choose 1–20 distinct tests.");
  const byId = new Map(tests.map((t) => [t.id, t]));
  return ids.map((id) => {
    const t = byId.get(id);
    if (!t || t.dynamic || t.flags.some((flag) => ["only", "skip", "todo", "fixme"].includes(flag)))
      throw new Error("This case cannot be selected directly. Check the declaration.");
    if (
      tests.some(
        (other) => other.id !== id && other.file === t.file && other.runnerName === t.runnerName,
      )
    )
      throw new Error("Duplicate test name. Give each case a unique runner title.");
    plan(t);
    return t;
  });
}

export function createRuns(root, run = execute) {
  const directory = join(root, "ui", ".test-explorer");
  const file = join(directory, "history.json");
  const history = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
  for (const item of history)
    if (["queued", "running"].includes(item.status)) item.status = "interrupted";
  const persist = () => {
    mkdirSync(directory, { recursive: true });
    writeFileSync(file + ".tmp", JSON.stringify(history), { mode: 0o600 });
    renameSync(file + ".tmp", file);
  };
  let busy = false;
  async function drain(queue) {
    try {
      for (const item of queue) {
        item.status = "running";
        item.started = new Date().toISOString();
        try {
          Object.assign(item, await run(root, item));
        } catch (error) {
          item.status = "failed";
          item.message = error.message;
        }
        item.duration = Date.now() - Date.parse(item.started);
        persist();
      }
    } finally {
      busy = false;
    }
  }
  return {
    history,
    start(tests, ids, version) {
      if (busy) throw new Error("Wait for the current selection to finish.");
      const batch = randomUUID();
      const queue = selection(tests, ids).map(({ id, title, file, runnerName }) => ({
        batch,
        id,
        title,
        file,
        runnerName,
        version,
        status: "queued",
        created: new Date().toISOString(),
      }));
      history.unshift(...queue);
      history.splice(100);
      persist();
      busy = true;
      drain(queue).catch((error) => {
        console.error(error);
        for (const t of queue) if (t.status === "queued") t.status = "interrupted";
      });
      return batch;
    },
  };
}
