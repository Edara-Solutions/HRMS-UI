import ts from "typescript";

const modules = [
  ["Delegated access", /(?:^|\/)platform-access-sessions?\b|\/platform\/access-session\//],
  [
    "Access & permissions",
    /\/shared\/auth\/(access-projections|permissions)\.|\/authorize-|\/platform-authority-/,
  ],
  ["Email", /\/emails\//],
  [
    "Authentication",
    /\bauth\b|login|sign-in|password|invitation|session|credential|return-destination/,
  ],
  ["Audit events", /audit/],
  ["Access & permissions", /authorization|rbac|access|permissions?|roles?|governance|delegat/],
  ["Organization", /organization|branches|departments|jobs/],
  ["Leads", /lead|conversion/],
  ["Plans & subscriptions", /plans?|subscriptions?/],
  ["Notifications", /notification/],
  ["Announcements", /announcement/],
  ["Email", /email|sending-domain/],
  ["People & identity", /people|person|identity|users?|profiles?/],
  ["Companies", /companies|company-(detail|setup|configs|activation)|\/setup\//],
  ["Overview", /overview|dashboard/],
  ["Infrastructure", /infra|architecture|config|logging|migration|diagnostic|scripts/],
];

function unwrap(node) {
  while (
    node &&
    (ts.isAsExpression(node) ||
      ts.isParenthesizedExpression(node) ||
      ts.isSatisfiesExpression(node))
  )
    node = node.expression;
  return node;
}

// Resolve literal data only. Never import test modules or evaluate their setup.
function literal(expr, env) {
  const node = unwrap(expr);
  if (!node) return undefined;
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isIdentifier(node)) return env.get(node.text);
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword)
    return node.kind === ts.SyntaxKind.TrueKeyword;
  if (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === "map"
  ) {
    const rows = literal(node.expression.expression, env);
    const fn = node.arguments[0];
    if (
      Array.isArray(rows) &&
      fn &&
      ts.isArrowFunction(fn) &&
      fn.parameters.length === 1 &&
      ts.isIdentifier(fn.parameters[0].name)
    ) {
      return rows.map((row) => literal(fn.body, new Map(env).set(fn.parameters[0].name.text, row)));
    }
  }
  if (ts.isArrayLiteralExpression(node)) {
    const rows = [];
    for (const item of node.elements) {
      if (ts.isSpreadElement(item)) {
        const extra = literal(item.expression, env);
        if (!Array.isArray(extra)) return undefined;
        rows.push(...extra);
      } else {
        const value = literal(item, env);
        rows.push(value === undefined ? item.getText() : value);
      }
    }
    return rows;
  }
  if (ts.isObjectLiteralExpression(node)) {
    const result = Object.create(null);
    for (const prop of node.properties) {
      if (ts.isSpreadAssignment(prop)) Object.assign(result, literal(prop.expression, env));
      if (ts.isPropertyAssignment(prop)) result[prop.name.text] = literal(prop.initializer, env);
      if (ts.isShorthandPropertyAssignment(prop)) result[prop.name.text] = env.get(prop.name.text);
    }
    return result;
  }
  if (ts.isPropertyAccessExpression(node)) {
    const obj = literal(node.expression, env);
    if (obj && Object.hasOwn(obj, node.name.text)) return obj[node.name.text];
  }
  if (ts.isConditionalExpression(node)) {
    const condition = literal(node.condition, env);
    if (condition !== undefined) return literal(condition ? node.whenTrue : node.whenFalse, env);
  }
  if (ts.isTemplateExpression(node)) {
    let value = node.head.text;
    for (const part of node.templateSpans) {
      const field = literal(part.expression, env);
      if (field === undefined) return undefined;
      value += display(field) + part.literal.text;
    }
    return value;
  }
}

function display(value) {
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function format(title, row, index) {
  const args = Array.isArray(row) ? row : [row];
  let pos = 0;
  return title.replace(/%[#isdfjoO%]|\$(\w+)/g, (token, key) => {
    if (token === "%#") return String(index);
    if (token === "%%") return "%";
    const value = key ? row?.[key] : args[pos++];
    return value === undefined ? token : display(value);
  });
}

function documentation(node, source) {
  const statement = ts.isExpressionStatement(node.parent) ? node.parent : node;
  const last = ts.getLeadingCommentRanges(source.text, statement.pos)?.at(-1);
  if (!last) return {};
  const lines = source.text.slice(last.pos, last.end);
  return Object.fromEntries(
    [
      ...lines.matchAll(
        /@(given|when|then|why|module|feature|behavior|deprecated|replacement)\s+([^\r\n]*?)(?:\s*\*\/)?\s*$/gm,
      ),
    ].map(([, key, value]) => [key, value.trim()]),
  );
}

function evidence(body, source) {
  const assertions = [];
  const steps = new Set();
  function visit(node) {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const name = ts.isIdentifier(callee)
        ? callee.text
        : ts.isPropertyAccessExpression(callee)
          ? callee.name.text
          : "";
      if (
        name &&
        !/^(expect|test|it|describe|to[A-Z]|vi|fn$|mockReturn|mockResolved|getBy|findBy|queryBy|filter$|map$|push$|json$|parse$|stringify$|resolve$|reject$|then$|catch$|from$|all$|forEach$|includes$|join$|slice$|getState$|waitFor$|act$)/.test(
          name,
        )
      ) {
        if (name === "inject" && node.arguments[0]) {
          const input = node.arguments[0].getText(source);
          const method = input.match(/method:\s*["']([A-Z]+)["']/)?.[1];
          const path = input.match(/url:\s*["'`]([^"'`?]+)/)?.[1];
          steps.add(method && path ? method + " " + path : "API request");
        } else steps.add(name);
      }
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const target = node.expression.expression.getText(source);
      if (/^expect(?:\.soft)?\(/.test(target) && /^to[A-Z]/.test(node.expression.name.text)) {
        assertions.push(node.getText(source));
        return;
      }
    }
    ts.forEachChild(node, visit);
  }
  if (body) visit(body);
  return { assertions, steps: [...steps] };
}

export function discover(file, text, helpers = new Map(), registration, constants = new Map()) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  if (source.parseDiagnostics.length)
    throw new Error(file + " — " + source.parseDiagnostics[0].messageText);
  const layer = file.startsWith("ui/")
    ? file.includes("/e2e/")
      ? "UI · E2E"
      : "UI · Unit"
    : file.includes("/integration/")
      ? "Backend · Integration"
      : file.includes("/integration-runner/") || file.startsWith("backend/scripts/")
        ? "Backend · Runner"
        : "Backend · Unit";
  const framework = layer.endsWith("E2E")
    ? "Playwright"
    : layer.startsWith("UI") || layer.endsWith("Integration") || layer.endsWith("Runner")
      ? "Bun"
      : "Vitest";
  const inferred = modules.find(([, pattern]) => pattern.test(file.toLowerCase()))?.[0] ?? "Shared";
  const tests = [];
  const imports = new Map();
  const aliases = new Map(["it", "test", "describe", "suite"].map((name) => [name, name]));
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (bindings && ts.isNamedImports(bindings))
      for (const item of bindings.elements) {
        const imported = item.propertyName?.text ?? item.name.text;
        if (constants.has(imported)) imports.set(item.name.text, constants.get(imported));
        if (aliases.has(item.propertyName?.text))
          aliases.set(item.name.text, item.propertyName.text);
      }
  }
  function walk(node, ctx) {
    if (ts.isBlock(node) || ts.isSourceFile(node)) {
      const env = new Map(ctx.env);
      for (const statement of node.statements) {
        if (ts.isVariableStatement(statement)) {
          for (const decl of statement.declarationList.declarations) {
            const value = literal(decl.initializer, env);
            if (ts.isIdentifier(decl.name)) env.set(decl.name.text, value);
            else if (ts.isObjectBindingPattern(decl.name))
              for (const part of decl.name.elements)
                env.set(part.name.text, value?.[part.name.text]);
          }
        }
        walk(statement, { ...ctx, env });
      }
      return;
    }
    if (ts.isForOfStatement(node)) {
      const rows = literal(node.expression, ctx.env);
      const binding = node.initializer.declarations?.[0]?.name;
      if (Array.isArray(rows) && binding) {
        for (const [index, row] of rows.entries()) {
          const env = new Map(ctx.env);
          if (ts.isIdentifier(binding)) env.set(binding.text, row);
          else
            binding.elements.forEach((part, i) => {
              if (part.name)
                env.set(
                  part.name.text,
                  row?.[ts.isArrayBindingPattern(binding) ? i : part.name.text],
                );
            });
          walk(node.statement, {
            ...ctx,
            env,
            params: [...ctx.params, "#" + (index + 1) + " " + display(row)],
          });
        }
      } else walk(node.statement, { ...ctx, dynamic: true });
      return;
    }
    if (!ts.isCallExpression(node))
      return ts.forEachChild(node, (child) => {
        walk(child, ctx);
      });
    const each =
      ts.isCallExpression(node.expression) &&
      node.expression.expression.getText(source).endsWith(".each");
    const callee = each ? node.expression.expression : node.expression;
    const [base, ...mods] = callee.getText(source).split(".");
    const helper = helpers.get(base);
    if (helper && !mods.length) {
      tests.push(
        ...discover(file, helper.text, new Map(), {
          name: base,
          arg: literal(node.arguments[0], ctx.env),
          file: helper.file,
        }),
      );
      return;
    }
    const kind = aliases.get(base);
    if (
      !kind ||
      mods.some(
        (mod) =>
          !["skip", "todo", "only", "each", "concurrent", "sequential", "fails", "fixme"].includes(
            mod,
          ),
      )
    ) {
      ts.forEachChild(node, (child) => {
        walk(child, ctx);
      });
      return;
    }
    const [name] = node.arguments;
    if (
      !name ||
      (mods.includes("skip") && node.arguments.length < 2 && !ts.isStringLiteralLike(name))
    )
      return;
    const callback = node.arguments.find(
      (arg) => ts.isArrowFunction(arg) || ts.isFunctionExpression(arg),
    );
    const title = literal(name, ctx.env);
    const rows = each ? literal(node.expression.arguments[0], ctx.env) : undefined;
    const notes = documentation(node, source);
    const dynamic = ctx.dynamic || typeof title !== "string" || (each && !Array.isArray(rows));
    const flags = [...ctx.flags, ...mods.filter((mod) => mod !== "each")];
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    for (const [i, row] of (Array.isArray(rows) ? rows : [undefined]).entries()) {
      const fields = new Map(ctx.fields);
      if (row && typeof row === "object" && !Array.isArray(row)) {
        for (const [key, value] of Object.entries(row)) fields.set(key, value);
      }
      const docs = { ...ctx.docs };
      for (const [key, value] of Object.entries(notes)) {
        docs[key] = value.replace(/\{\{(\w+)\}\}/g, (token, name) => {
          const field = fields.has(name) ? fields.get(name) : ctx.env.get(name);
          return ["string", "number", "boolean"].includes(typeof field) ? String(field) : token;
        });
      }
      const label = typeof title === "string" ? title : name.getText(source);
      const resolved = each ? format(label, row, i) : label;
      const params = Array.isArray(rows)
        ? [...ctx.params, "#" + (i + 1) + " " + display(row)]
        : ctx.params;
      if (kind === "describe" || kind === "suite") {
        if (callback)
          walk(callback.body, {
            ...ctx,
            docs,
            fields,
            dynamic,
            flags,
            params,
            suites: [...ctx.suites, resolved],
          });
        continue;
      }
      const feature =
        docs.feature ||
        ctx.suites.join(" › ") ||
        file
          .split("/")
          .pop()
          .split(/\.(test|spec)\./)[0]
          .replaceAll("-", " ");
      tests.push({
        file,
        sourceFile: registration?.file ?? file,
        line,
        layer,
        framework,
        module: docs.module || inferred,
        feature,
        title: resolved,
        runnerName: [...ctx.suites, resolved].join(" "),
        docs,
        params,
        dynamic,
        flags,
        ...evidence(callback?.body, source),
        code: node.getText(source),
      });
    }
  }
  const initial = { env: imports, suites: [], docs: {}, params: [], flags: [], dynamic: false };
  if (registration) {
    for (const statement of source.statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const decl of statement.declarationList.declarations) {
        if (decl.name.text !== registration.name || !decl.initializer?.body) continue;
        initial.env.set(decl.initializer.parameters[0].name.text, registration.arg);
        walk(decl.initializer.body, initial);
      }
    }
  } else walk(source, initial);
  return tests;
}
