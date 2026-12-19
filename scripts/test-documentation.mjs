import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import ts from "typescript";

export const baselinePath = "docs/test-documentation-baseline.txt";
const digest = (text) =>
  createHash("sha256").update(text.replaceAll("\r\n", "\n")).digest("hex").slice(0, 24);
const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
export function testFiles() {
  return git(
    "ls-files",
    "--cached",
    "--others",
    "--exclude-standard",
    "-z",
    "--",
    "tests",
    "src",
    "scripts",
  )
    .split("\0")
    .filter(
      (file) =>
        /^(?:tests\/.*\.test\.ts|tests\/e2e\/.*\.(?:test|spec)\.[cm]?[jt]sx?|tests\/helpers\/world\/.*-conformance\.ts|src\/.*\.test\.tsx?|scripts\/.*\.test\.mjs)$/.test(
          file,
        ) && existsSync(file),
    );
}

function annotations(node, source) {
  const pos = ts.isExpressionStatement(node.parent) ? node.parent.pos : node.pos;
  const range = ts.getLeadingCommentRanges(source.text, pos)?.at(-1);
  if (!range) return {};
  return Object.fromEntries(
    [
      ...source.text
        .slice(range.pos, range.end)
        .matchAll(/@(given|when|then|why|reviewed)\s+([^\r\n]*?)(?:\s*\*\/)?\s*$/gm),
    ].map(([, k, v]) => [k, v.trim()]),
  );
}

export function inspect(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  if (source.parseDiagnostics.length)
    throw new Error(file + " " + source.parseDiagnostics[0].messageText);
  const names = new Map(["it", "test", "describe", "suite"].map((name) => [name, name]));
  for (const stmt of source.statements) {
    if (!ts.isImportDeclaration(stmt)) continue;
    const bindings = stmt.importClause?.namedBindings;
    if (bindings && ts.isNamedImports(bindings))
      for (const binding of bindings.elements) {
        if (names.has(binding.propertyName?.text))
          names.set(binding.name.text, binding.propertyName.text);
      }
  }
  const cases = [];
  const seen = new Map();
  function visit(node, suites = [], inherited = {}, tables = []) {
    if (ts.isForOfStatement(node)) {
      visit(node.statement, suites, inherited, [...tables, node.expression.getText(source)]);
      return;
    }
    if (ts.isCallExpression(node)) {
      let target = node.expression;
      while (ts.isCallExpression(target) || ts.isTaggedTemplateExpression(target))
        target = ts.isCallExpression(target) ? target.expression : target.tag;
      const [base, ...mods] = target.getText(source).split(".");
      const kind = names.get(base);
      if (
        kind &&
        mods.every((m) =>
          [
            "each",
            "skip",
            "todo",
            "only",
            "concurrent",
            "sequential",
            "fails",
            "fixme",
            "skipIf",
            "runIf",
            "for",
          ].includes(m),
        )
      ) {
        const [title] = node.arguments;
        if (
          !title ||
          (mods.includes("skip") && node.arguments.length < 2 && !ts.isStringLiteralLike(title))
        )
          return;
        const docs = { ...inherited, ...annotations(node, source) };
        const label = title.getText(source);
        if (kind === "describe" || kind === "suite") {
          const body = node.arguments.find(
            (arg) => ts.isArrowFunction(arg) || ts.isFunctionExpression(arg),
          );
          if (body)
            visit(body.body, [...suites, label], docs, [
              ...tables,
              node.expression.getText(source),
            ]);
          return;
        }
        const key = JSON.stringify([file, ...suites, label]);
        const ordinal = seen.get(key) ?? 0;
        seen.set(key, ordinal + 1);
        const id = digest(key + ordinal);
        const hash = digest([...tables, node.getText(source)].join("\n"));
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        cases.push({ file, id, hash, line, docs, label });
        return;
      }
    }
    ts.forEachChild(node, (child) => {
      visit(child, suites, inherited, tables);
    });
  }
  visit(source);
  return cases;
}

export function statusOf(entry, baseline, previous) {
  const { docs, id, hash } = entry;
  const complete = ["given", "when", "then"].every(
    (k) => docs[k] && !/^(?:todo|tbd|n\/a|\.{3})[.!]?$/i.test(docs[k]),
  );
  if (!complete) {
    if (baseline.get(id) === hash && !docs.given && !docs.when && !docs.then) return "derived";
    return baseline.has(id) ? "stale" : "missing";
  }
  if (
    previous &&
    previous.hash !== hash &&
    docs.reviewed !== hash &&
    ["given", "when", "then", "why"].every((k) => docs[k] === previous.docs[k])
  )
    return "stale";
  return "written";
}

export function audit(base = process.env.TEST_DOCS_BASE || "HEAD") {
  const history = new Set(git("ls-tree", "-r", "--name-only", base).split("\n"));
  const changed = new Set(git("diff", "--name-only", base, "--").split("\n"));
  const baseline = new Map(
    readFileSync(baselinePath, "utf8")
      .trim()
      .split(/\r?\n/)
      .map((row) => row.split(" ")),
  );
  if (history.has(baselinePath)) {
    const old = new Set(
      git("show", base + ":" + baselinePath)
        .trim()
        .split(/\r?\n/),
    );
    for (const [id, hash] of baseline)
      if (!old.has(id + " " + hash))
        throw new Error("Historical test exemptions cannot be added or changed.");
  }
  const totals = { written: 0, derived: 0, missing: 0, stale: 0 };
  for (const file of testFiles()) {
    const before =
      history.has(file) && changed.has(file) ? inspect(file, git("show", base + ":" + file)) : [];
    const prior = new Map(before.map((entry) => [entry.id, entry]));
    const text = readFileSync(file, "utf8");
    const entries = inspect(file, text);
    if (
      !entries.length &&
      !file.includes("tests/helpers/") &&
      !/\bdescribe(?:SessionStoreConformance|AuthorizationConformance|ThrottleConformance)\s*\(/.test(
        text,
      )
    ) {
      totals.missing++;
      console.error(
        file +
          " — no recognized test declarations. Check the runner syntax or add discovery support.",
      );
    }
    for (const entry of entries) {
      const state = statusOf(entry, baseline, prior.get(entry.id));
      totals[state]++;
      if (state === "missing" || state === "stale") {
        console.error(
          file +
            ":" +
            entry.line +
            " " +
            state +
            " " +
            entry.label +
            " — add or update @given, @when and @then." +
            (state === "stale" && entry.docs.then
              ? " If still accurate, confirm with @reviewed " + entry.hash
              : ""),
        );
      }
    }
  }
  console.log("Test declarations", totals);
  if (totals.missing || totals.stale) process.exitCode = 1;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) audit();
