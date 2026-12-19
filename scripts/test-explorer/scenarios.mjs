import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { baselinePath, inspect, statusOf } from "../test-documentation.mjs";

export function documentationContext(root, hash) {
  const stores = new Map();
  for (const repo of ["ui", "backend"]) {
    const cwd = join(root, repo);
    const path = join(cwd, baselinePath);
    const text = existsSync(path) ? readFileSync(path, "utf8") : "";
    hash.update(text);
    const baseline = new Map(
      text
        .trim()
        .split(/\r?\n/)
        .map((line) => line.split(" ")),
    );
    const changes = new Set();
    if (existsSync(join(cwd, ".git"))) {
      const diff = execFileSync(
        "git",
        ["diff", "--name-only", "--diff-filter=M", "HEAD", "--", "tests", "src", "scripts"],
        { cwd, encoding: "utf8" },
      );
      for (const file of diff.split("\n")) changes.add(file);
      hash.update(diff);
    }
    stores.set(repo, { cwd, baseline, changes });
  }
  return (path, text) => {
    const [repo, ...parts] = path.split("/");
    const file = parts.join("/");
    const { cwd, baseline, changes } = stores.get(repo);
    const cases = inspect(file, text);
    const previous = new Map();
    if (changes.has(file) && cases.some((t) => t.docs.then)) {
      const original = execFileSync("git", ["show", "HEAD:" + file], {
        cwd,
        encoding: "utf8",
        maxBuffer: 16000000,
      });
      for (const old of inspect(file, original)) previous.set(old.id, old);
    }
    return new Map(
      cases.map((entry) => [entry.line, statusOf(entry, baseline, previous.get(entry.id))]),
    );
  };
}

const outcomes = new Map([
  [200, "success"],
  [201, "created"],
  [202, "accepted"],
  [204, "success without a response body"],
  [400, "bad request"],
  [401, "authentication required"],
  [403, "forbidden"],
  [404, "not found"],
  [409, "conflict"],
  [422, "validation failure"],
  [429, "too many requests"],
  [500, "server error"],
]);

function readable(name) {
  if (name.includes("/") || name.includes(" ")) return name;
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[-_]/g, " ")
    .replace(/^make /i, "")
    .trim();
}
function clause(text) {
  return text.replace(/^[a-z]/, (letter) => letter.toUpperCase()).replace(/([^.!?])$/, "$1.");
}
function facts(assertions) {
  const values = new Set();
  for (const assertion of assertions) {
    const status = assertion.match(/\.(?:statusCode|status)\)\.toBe\((\d{3})\)$/);
    if (status)
      values.add(
        "HTTP " +
          status[1] +
          (outcomes.has(+status[1]) ? " (" + outcomes.get(+status[1]) + ")" : ""),
      );
    const reason = assertion.match(
      /\.(?:code|reason|kind|state|status)\)\.to(?:Be|Equal)\(["']([A-Z_0-9]+)["']\)$/,
    );
    if (reason) values.add(reason[1]);
    const count = assertion.match(/^expect\(([\w.]+)\)\.toHaveLength\((\d+)\)$/);
    if (count) values.add(readable(count[1]) + " count = " + count[2]);
    const visible = assertion.match(
      /(?:getByText|getByLabel|findByText)\(["']([^"']{1,64})["']\)\)\.to(?:BeVisible|BeInTheDocument)\(/,
    );
    if (visible) values.add("Visible text “" + visible[1] + "”");
  }
  return [...values].slice(0, 5);
}

function describeCheck(assertion) {
  const match = assertion.replace(/\s+/g, " ").match(/^expect\((.+)\)\.(not\.)?(to\w+)\((.*)\)$/);
  if (!match) return "";
  const [, subject, negative, matcher, value] = match;
  const phrases = {
    toBe: "equals",
    toEqual: "matches",
    toStrictEqual: "exactly matches",
    toBeNull: "is null",
    toBeDefined: "is defined",
    toBeUndefined: "is undefined",
    toContain: "contains",
    toThrow: "throws",
    toHaveBeenCalled: "was called",
    toHaveLength: "has length",
    toBeVisible: "is visible",
    toHaveURL: "has URL",
    toHaveBeenCalledTimes: "has call count",
    toMatchObject: "includes the fields",
  };
  if (!Object.hasOwn(phrases, matcher) || subject.length + value.length > 130) return "";
  if (
    matcher === "toBe" &&
    /\.ok$|\.success$/.test(subject) &&
    !negative &&
    ["true", "false"].includes(value)
  )
    return value === "true" ? "The operation succeeds." : "The operation reports failure.";
  return (
    (negative ? "The test rules out this result — " : "") +
    subject +
    " " +
    phrases[matcher] +
    (value ? " " + value : "") +
    "."
  );
}

export function summarize(test, state) {
  if (state === "written" && Object.values(test.docs).some((v) => v.includes("{{")))
    state = "missing";
  test.documentation = state;
  if (state !== "derived") return;
  const subject = readable(test.feature.split(" › ").join(" / "));
  const setup = test.steps.filter((name) =>
    /^(seed|build|mock|fixture|setup|given|render|signIn|login|arrange|createTest)/i.test(name),
  );
  const actions = test.steps.filter(
    (name) =>
      !setup.includes(name) &&
      ![
        "useCase",
        "makeDeps",
        "deps",
        "on",
        "Object",
        "get",
        "set",
        "run",
        "execute",
        "safeParse",
      ].includes(name),
  );
  const checks = facts(test.assertions);
  const inputs = test.params.map((p) => p.replace(/^#\d+ /, "")).filter((p) => p.length < 90);
  const context = [subject, ...inputs].join(" · ");
  test.summary = {
    context,
    setup: setup.slice(0, 4),
    actions: actions.slice(0, 5),
    outcome: clause(test.title),
    explanation: [...new Set(test.assertions.map(describeCheck).filter(Boolean))]
      .slice(0, 2)
      .join(" "),
    checks,
  };
}
