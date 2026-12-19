import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { globSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { discover } from "./catalog.mjs";
import { enrich, matchRequirements, readRequirements } from "./insights.mjs";
import { applyDecisions, fingerprint, markdown, readDecisions, reviewCases } from "./review.mjs";
import { createRuns } from "./runner.mjs";
import { documentationContext, summarize } from "./scenarios.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const patterns = [
  "backend/tests/**/*.test.ts",
  "backend/scripts/**/*.test.mjs",
  "ui/src/**/*.test.{ts,tsx}",
  "ui/scripts/**/*.test.mjs",
  "ui/tests/e2e/**/*.{spec,test}.{ts,tsx,js,jsx,mjs,mts,cjs,cts}",
];
const cache = new Map();
let current;

// Read the generated contract keys used as case names without loading application code.
function contractConstants(hash) {
  const constants = new Map();
  const api = join(root, "ui/src/shared/api/operations");
  const read = (path, directory = api) => {
    const text = readFileSync(join(directory, path), "utf8");
    hash.update(text);
    return text;
  };
  const generated = join(root, "ui/contracts/generated");
  for (const file of globSync("platform-*-operations.ts", { cwd: api })) {
    const text = read(file);
    const name = text.match(/export const (\w+Operations) = \{/u)?.[1];
    if (!name) continue;
    const operations = Object.create(null);
    for (const [, alias, path] of text.matchAll(
      /import \{ operation as (\w+) \} from "@\/generated\/(platform\/[\w-]+)"/g,
    )) {
      const key = read(path + ".ts", generated).match(
        /defineOperation\(\{[^}]*?\bkey: "([^"]+)"/u,
      )?.[1];
      if (key) operations[alias] = { key };
    }
    constants.set(name, operations);
  }
  const modes = read("authorization.ts", generated).match(
    /const generatedRefusalModes = \[([^\]]+)\]/u,
  );
  if (modes)
    constants.set(
      "generatedRefusalModes",
      Array.from(modes[1].matchAll(/"([^"]+)"/g), (m) => m[1]),
    );
  return constants;
}

export function scan() {
  const files = globSync(patterns, { cwd: root })
    .map((file) => file.replaceAll("\\", "/"))
    .sort();
  const entries = [];
  const warnings = [];
  for (const dir of ["backend", "ui"])
    if (!files.some((file) => file.startsWith(dir + "/")))
      warnings.push("No tests found in " + dir);
  const hash = createHash("sha256");
  const documentation = documentationContext(root, hash);
  const helperStates = new Map();
  let constants;
  try {
    constants = contractConstants(hash);
  } catch (error) {
    warnings.push("Could not resolve generated contracts: " + error.message);
  }
  const helpers = new Map();
  for (const file of globSync("backend/tests/helpers/world/*-conformance.ts", { cwd: root })) {
    const text = readFileSync(join(root, file), "utf8");
    helperStates.set(file.replaceAll("\\", "/"), documentation(file.replaceAll("\\", "/"), text));
    hash.update(text);
    for (const [, name] of text.matchAll(/export const (describe\w+)\s*=/g))
      helpers.set(name, { file: file.replaceAll("\\", "/"), text });
  }
  const helperVersion = hash.copy().digest("hex");
  for (const file of files) {
    const path = join(root, file);
    const stat = statSync(path);
    const stamp = stat.mtimeMs + "-" + stat.size + helperVersion;
    hash.update(file + stamp);
    if (cache.get(file)?.stamp !== stamp) {
      try {
        const text = readFileSync(path, "utf8");
        const tests = discover(file, text, helpers, undefined, constants);
        const states = documentation(file, text);
        const sourceRevision = fingerprint(text);
        for (const t of tests) {
          t.sourceRevision = sourceRevision;
          summarize(t, (helperStates.get(t.sourceFile) ?? states).get(t.line) ?? "missing");
        }
        cache.set(file, { stamp, tests });
      } catch (error) {
        cache.set(file, { stamp, tests: [], error: error.message });
      }
    }
    const entry = cache.get(file);
    if (!entry.tests.length) warnings.push(entry.error || "No declarations recognized in " + file);
    entries.push(...entry.tests);
  }
  const decisions = readDecisions(hash);
  const requirements = readRequirements(root, hash, decisions);
  const version = hash.digest("hex");
  if (current?.version === version) return current;
  const seen = new Map();
  const tests = entries.map(({ code, ...fields }) => {
    const key = JSON.stringify([fields.file, fields.feature, fields.title, fields.params]);
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    const id = createHash("sha256")
      .update(key + ":" + n)
      .digest("hex")
      .slice(0, 20);
    return { ...fields, id, code };
  });
  reviewCases(tests);
  const active = tests.filter((t) => t.quality !== "Deprecated");
  const groups = enrich(active);
  for (const t of tests)
    if (t.quality === "Deprecated") {
      t.behavior = t.feature;
      t.duplicates = [];
    }
  const rules = matchRequirements(requirements, active);
  applyDecisions(rules, tests, decisions);
  const details = new Map(
    tests.map((test) => [
      test.id,
      JSON.stringify({
        ...test,
        url:
          pathToFileURL(join(root, test.sourceFile)).href.replace("file:///", "vscode://file/") +
          ":" +
          test.line,
      }),
    ]),
  );
  const summary = tests.map(({ code, assertions, ...fields }) => ({
    ...fields,
    count: assertions.length,
  }));
  current = {
    version,
    tests: summary,
    details,
    report: markdown({ tests, rules, files: files.length, warnings }),
    json: JSON.stringify({ version, files: files.length, warnings, tests: summary, groups, rules }),
  };
  return current;
}

function openBrowser(url) {
  const [program, ...args] =
    process.platform === "win32"
      ? ["rundll32.exe", "url.dll,FileProtocolHandler", url]
      : [process.platform === "darwin" ? "open" : "xdg-open", url];
  execFile(program, args, { windowsHide: true }, (error) => {
    if (error) console.warn("Open Test Explorer manually at " + url);
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.EXPLORER_PORT || 4399);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("EXPLORER_PORT must be between 1 and 65535.");
  const autoOpen = process.argv.includes("--open");
  const host = "127.0.0.1";
  const origin = "http://" + host + ":" + port;
  const runs = createRuns(root);
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (
      req.headers.host !== host + ":" + port ||
      (req.method !== "GET" &&
        !(
          req.method === "POST" &&
          req.url === "/runs" &&
          req.headers.origin === origin &&
          req.headers["content-type"] === "application/json" &&
          req.headers["x-explorer"] === "run"
        )) ||
      (req.headers.origin && req.headers.origin !== origin) ||
      req.headers["sec-fetch-site"] === "cross-site"
    )
      return res.writeHead(403).end();
    try {
      if (req.url === "/runs") {
        res.setHeader("Content-Type", "application/json");
        if (req.method === "GET") return res.end(JSON.stringify(runs.history));
        let body = "";
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 4096) return res.writeHead(413).end();
        }
        try {
          const { ids, version } = JSON.parse(body);
          const catalog = scan();
          if (version !== catalog.version)
            throw new Error("The catalog changed. Refresh before running.");
          const batch = runs.start(catalog.tests, ids, version);
          return res.writeHead(202).end(JSON.stringify({ batch }));
        } catch (error) {
          return res.writeHead(400).end(JSON.stringify({ error: error.message }));
        }
      }
      const asset = new Map([
        ["/runs.js", ["runs.js", "text/javascript"]],
        ["/", ["index.html", "text/html"]],
        ["/app.js", ["app.js", "text/javascript"]],
        ["/language.mjs", ["language.mjs", "text/javascript"]],
        ["/style.css", ["style.css", "text/css"]],
      ]).get(req.url);
      if (asset) {
        const data = readFileSync(new URL(asset[0], import.meta.url));
        return res.writeHead(200, { "Content-Type": asset[1] + "; charset=utf-8" }).end(data);
      }
      if (req.url === "/review.md") {
        const catalog = scan();
        return res
          .writeHead(200, {
            "Content-Type": "text/markdown; charset=utf-8",
            "Content-Disposition": "attachment; filename=test-quality-review.md",
          })
          .end(catalog.report);
      }
      if (req.url === "/catalog") {
        const catalog = scan();
        if (req.headers["if-none-match"] === catalog.version) return res.writeHead(304).end();
        return res
          .writeHead(200, { "Content-Type": "application/json", ETag: catalog.version })
          .end(catalog.json);
      }
      const detail = current?.details.get(req.url.slice(1));
      if (detail) return res.writeHead(200, { "Content-Type": "application/json" }).end(detail);
      res.writeHead(404).end();
    } catch (error) {
      console.error(error);
      res.writeHead(500).end();
    }
  });
  server.once("error", async (error) => {
    if (autoOpen && error.code === "EADDRINUSE") {
      try {
        const response = await fetch(origin, {
          redirect: "error",
          signal: AbortSignal.timeout(3000),
        });
        if (
          response.ok &&
          (await response.text()).includes("<title>Test explorer · Edara</title>")
        ) {
          console.log("Test Explorer already running · " + origin);
          openBrowser(origin);
          return;
        }
      } catch {
        // Another service may be listening on this port.
      }
    }
    console.error(
      error.code === "EADDRINUSE"
        ? "Port " + port + " is busy. Choose another EXPLORER_PORT."
        : error.message,
    );
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    console.log("Test Explorer · " + origin);
    if (autoOpen) openBrowser(origin);
  });
}
