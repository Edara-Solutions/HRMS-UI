import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { pathToFileURL } from "node:url";

import ts from "typescript";

const baselineFile = "docs/architecture-baseline.txt";
const config = ts.readConfigFile("tsconfig.app.json", ts.sys.readFile);
if (config.error) throw new Error("Cannot read tsconfig.app.json");
const aliases = Object.entries(config.config.compilerOptions.paths);

function targetOf(file, specifier) {
  if (specifier.startsWith(".")) return posix.join(posix.dirname(file), specifier);
  for (const [pattern, [destination]] of aliases) {
    if (pattern.endsWith("/*") && specifier.startsWith(pattern.slice(0, -1))) {
      return posix.normalize(destination.slice(0, -1) + specifier.slice(pattern.length - 1));
    }
    if (specifier === pattern) return posix.normalize(destination);
  }
  return posix.normalize(specifier);
}

// Only actual module references count, including type imports and lazy imports.
function moduleName(node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier;
  if (ts.isExternalModuleReference(node)) return node.expression;
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
    return node.argument.literal;
  if (
    ts.isCallExpression(node) &&
    (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === "require"))
  )
    return node.arguments[0];
}

const senders = new Set([
  "requestCompanyOperation",
  "requestPlatformOperation",
  "requestDelegatedOperation",
  "requestAudienceOperation",
  "sendCompanyCommand",
  "sendPlatformCommand",
  "sendDelegatedCommand",
  "sendAudienceCommand",
  "executeOperationRequest",
  "executePublicRequest",
]);

function rulesFor(file, flag) {
  const component = /\/ui\//.test(file) || file.endsWith(".tsx");
  const localNames = new Map();
  return {
    dependency(target, node) {
      if (file.startsWith("src/shared/")) return;
      if (/^contracts\/generated(?:\/|$)/.test(target))
        flag("generated-outside-shared", target, node);
      if (target === "ky") flag("raw-client", target, node);
      if (ts.isImportDeclaration(node)) {
        const bindings = node.importClause?.namedBindings;
        if (bindings && ts.isNamedImports(bindings)) {
          for (const name of bindings.elements)
            localNames.set(name.name.text, name.propertyName?.text ?? name.name.text);
        }
      }
    },
    expression(node) {
      if (file.startsWith("src/shared/") || !ts.isCallExpression(node)) return;
      const callee = node.expression;
      const name = ts.isIdentifier(callee)
        ? (localNames.get(callee.text) ?? callee.text)
        : ts.isPropertyAccessExpression(callee)
          ? callee.name.text
          : undefined;
      if (
        name === "fetch" &&
        (ts.isIdentifier(callee) || ["window", "globalThis"].includes(callee.expression.getText()))
      ) {
        flag("raw-client", "fetch", node);
      }
      if (component && senders.has(name)) {
        const operation =
          node.arguments[
            ["requestAudienceOperation", "sendAudienceCommand", "executeOperationRequest"].includes(
              name,
            )
              ? 1
              : 0
          ];
        flag(
          "transport-in-view",
          name + " " + (operation?.getText().replace(/\s+/g, " ") ?? ""),
          node,
        );
      }
    },
  };
}

function recordShape(report, file, node, line) {
  const type = ts.isInterfaceDeclaration(node) ? node : node.type;
  if (
    !node.heritageClauses &&
    type.members?.length >= 3 &&
    type.members.every(ts.isPropertySignature)
  ) {
    const shape = type.members
      .map((member) => member.getText().trim().replace(/[;,]$/, ""))
      .sort()
      .join("\n");
    if (!report.shapes.has(shape)) report.shapes.set(shape, []);
    report.shapes.get(shape).push(file + ":" + line + " " + node.name.text);
  }
}

function recordMetrics(report, file, node, owner) {
  const source = node.getSourceFile();
  const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  if (ts.isFunctionLike(node) && node.body) {
    owner = {
      file,
      line,
      name: node.name?.getText() ?? node.parent?.name?.getText() ?? "(callback)",
      branches: 0,
    };
    report.functions.push(owner);
  }
  if (
    owner &&
    (ts.isIfStatement(node) ||
      ts.isCaseClause(node) ||
      ts.isConditionalExpression(node) ||
      ts.isIterationStatement(node, false) ||
      ts.isCatchClause(node))
  )
    owner.branches++;
  if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node))
    recordShape(report, file, node, line);
  if (
    ts.isTypeReferenceNode(node) &&
    /^z\.(input|output|infer)$/.test(node.typeName.getText()) &&
    /\b(requestSchema|responses)\b/.test(node.getText())
  )
    report.lookups.set(file, (report.lookups.get(file) ?? 0) + 1);

  return owner;
}

export function inspect(file, text, report) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const findings = [];
  function flag(rule, detail, node) {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    findings.push({ key: [rule, file, detail].join(" | "), line });
  }
  if (/^(types|utils|helpers|common)\.[cm]?tsx?$/i.test(posix.basename(file))) {
    flag("generic-filename", "name the responsibility", source);
  }
  const rule = rulesFor(file, flag);
  function visit(node, owner) {
    const specifier = moduleName(node);
    if (specifier && ts.isStringLiteralLike(specifier))
      rule.dependency(targetOf(file, specifier.text), node);
    rule.expression?.(node);
    if (report) owner = recordMetrics(report, file, node, owner);
    ts.forEachChild(node, (child) => visit(child, owner));
  }
  visit(source);
  return findings;
}

// Keep the multiplicity of identical edges without depending on source line numbers.
export function entries(findings) {
  const counts = new Map();
  return new Map(
    findings.map(({ key, line }) => {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return [count === 1 ? key : key + " | #" + count, line];
    }),
  );
}

export function compare(current, baseline, previous) {
  const errors = [];
  const accepted = new Set(baseline);
  if (accepted.size !== baseline.length) errors.push("Duplicate architecture baseline entry");
  for (const [key, line] of current) {
    if (!accepted.has(key)) errors.push("New violation at line " + line + ": " + key);
  }
  for (const key of accepted) {
    if (!previous.has(key)) errors.push("Baseline growth is forbidden: " + key);
    if (!current.has(key)) errors.push("Remove resolved entry: " + key);
  }
  return errors;
}

const rows = (text) => text.split(/\r?\n/).filter(Boolean);
const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });

function previousEntries(base, baseline) {
  if (git("ls-tree", "--name-only", base, "--", baselineFile).trim()) {
    return new Set(rows(git("show", base + ":" + baselineFile)));
  }
  // First adoption: verify every proposed exemption against the original source.
  const paths = new Set(git("ls-tree", "-r", "--name-only", "-z", base, "--", "src").split("\0"));
  const files = new Set(baseline.map((key) => key.split(" | ")[1]));
  return new Set(
    entries(
      [...files]
        .filter((file) => paths.has(file))
        .flatMap((file) => inspect(file, git("show", base + ":" + file))),
    ).keys(),
  );
}

function showReport(report, current) {
  console.log([...current.keys()].sort().join("\n"));
  console.log("\nReview only: most branches per function (nested functions counted separately)");
  for (const fn of report.functions.sort((a, b) => b.branches - a.branches).slice(0, 10)) {
    console.log(fn.branches, fn.file + ":" + fn.line, fn.name);
  }
  console.log("\nReview only: matching property declarations");
  for (const group of report.shapes.values()) if (group.length > 1) console.log(group.join(" / "));
  console.log(
    "\nReview only: direct schema type lookups",
    [...report.lookups.values()].reduce((a, b) => a + b, 0),
    "in",
    report.lookups.size,
    "files",
  );
  for (const [file, count] of [...report.lookups].sort((a, b) => b[1] - a[1]))
    console.log(count, file);
}

function main() {
  const report = process.argv.includes("--report")
    ? { functions: [], shapes: new Map(), lookups: new Map() }
    : undefined;
  const files = readdirSync("src", { recursive: true })
    .map((file) => "src/" + file.replaceAll("\\", "/"))
    .filter(
      (file) =>
        /\.[cm]?tsx?$/.test(file) &&
        !/\.(test|spec|d)\.[cm]?tsx?$/.test(file) &&
        !file.startsWith("src/test/") &&
        ![
          "src/routeTree.gen.ts",
          "src/shared/audit-catalog/audit-event-catalog.ts",
          "src/widgets/audit-detail/model/audit-enum-fields.ts",
        ].includes(file),
    )
    .sort();
  if (!files.length) throw new Error("No TypeScript source files found");
  const current = entries(
    files.flatMap((file) => inspect(file, readFileSync(file, "utf8"), report)),
  );
  console.log("Architecture:", files.length, "files,", current.size, "findings");
  if (report) return showReport(report, current);
  const baseline = rows(readFileSync(baselineFile, "utf8"));
  const base = process.env.ARCHITECTURE_BASE || "HEAD";
  const previous = previousEntries(/^0+$/.test(base) ? "HEAD" : base, baseline);
  const errors = compare(current, baseline, previous);
  if (errors.length) {
    console.error(
      errors.join("\n"),
      "\nSee docs/architecture.md. Fix new violations and delete resolved rows.",
    );
    process.exitCode = 1;
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();
