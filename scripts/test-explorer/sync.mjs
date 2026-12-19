import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { digest } from "../test-coverage.mjs";
import { fingerprint } from "./review.mjs";
import { scan } from "./server.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const catalog = scan();
const { tests, rules, warnings } = JSON.parse(catalog.json);
const byId = new Map(tests.map((t) => [t.id, t]));
const stale = rules.filter((r) => r.status !== "Covered" || !r.evidence.length);
if (warnings.length || stale.length || !rules.length)
  throw new Error(
    [...warnings, ...stale.map((r) => r.rule + " — " + r.reason)].join("\n") ||
      "No coverage decisions",
  );
const output = new Map();
for (const repo of ["backend", "ui"]) {
  const files = {};
  const behaviors = [];
  for (const rule of rules) {
    const paths = [
      ...new Set([
        ...rule.sources.map((s) => s.path),
        ...rule.evidence.flatMap((id) => [byId.get(id).file, byId.get(id).sourceFile]),
      ]),
    ]
      .filter((path) => path.startsWith(repo + "/"))
      .sort();
    if (!paths.length) continue;
    const local = paths.map((path) => path.slice(repo.length + 1));
    behaviors.push({
      id: fingerprint(rule.domain + "\n" + rule.rule),
      statement: rule.rule,
      files: local,
    });
    for (const [i, path] of paths.entries())
      files[local[i]] = digest(readFileSync(join(root, path), "utf8"));
  }
  if (repo === "ui")
    files["scripts/test-explorer/reviewed-rules.json"] = digest(
      readFileSync(join(root, repo, "scripts/test-explorer/reviewed-rules.json"), "utf8"),
    );
  const indent = repo === "backend" ? "\t" : 2;
  const manifest = JSON.stringify({ behaviors, files }, null, indent) + "\n";
  const formatted =
    repo === "ui"
      ? execFileSync(
          process.execPath,
          [
            "node_modules/@biomejs/biome/bin/biome",
            "format",
            "--stdin-file-path=docs/test-coverage.json",
          ],
          { cwd: join(root, repo), input: manifest, encoding: "utf8" },
        ).replaceAll("\r\n", "\n")
      : manifest;
  output.set(repo + "/docs/test-coverage.json", formatted);
}
output.set("ui/docs/test-quality-review.md", catalog.report);
const guide = [
  "# Test Explorer module guide",
  "",
  "From the UI checkout run `bun run test:explore`. Open a module below, read the scenario and its assertions, then use **Run test**. The example links open the local explorer on port 4399. **Runs** contains local results and failure output.",
  "",
  "To investigate an existing behavior, start with a reviewed example. Choose its module and remove any search filters to browse neighboring cases. Compare layers before adding a test. The module totals include historical and deprecated cases. The listed behaviors reflect inspected evidence only.",
  "",
  "See the [runner and review guide](../scripts/test-explorer/README.md) and the [full evidence report](test-quality-review.md).",
];
for (const name of [...new Set(tests.map((t) => t.module))].sort()) {
  const entries = tests.filter((t) => t.module === name);
  const layers = Object.entries(Object.groupBy(entries, (t) => t.layer))
    .sort()
    .map(([layer, cases]) => layer + " (" + cases.length + ")");
  const reviewed = rules.filter((r) => r.evidence.some((id) => byId.get(id).module === name));
  guide.push("", "## " + name, "", layers.join(" · "), "");
  for (const rule of reviewed) {
    const example = rule.evidence.map((id) => byId.get(id)).find((t) => t.module === name);
    guide.push("- " + rule.rule + " [Inspect the test](http://127.0.0.1:4399/#" + example.id + ")");
  }
  if (!reviewed.length) guide.push("No behavior has reviewed evidence in this module yet.");
  const unreviewed = entries.filter((t) => t.quality === "Screened");
  const pendingFiles = [...new Set(unreviewed.map((t) => t.file))].filter(
    (file) => !entries.some((t) => t.file === file && t.reviews.length),
  );
  guide.push(
    "",
    unreviewed.length +
      " cases have automated screening only. " +
      pendingFiles.length +
      " files with screened cases have no linked behavior in this module.",
  );
  if (pendingFiles.length) {
    guide.push("", "<details><summary>Files to review</summary>", "");
    for (const file of pendingFiles.sort()) {
      const test = unreviewed.find((t) => t.file === file);
      guide.push("- [" + file + "](http://127.0.0.1:4399/#" + test.id + ")");
    }
    guide.push("", "</details>");
  }
}
output.set("ui/docs/test-modules.md", guide.join("\n") + "\n");
for (const [path, text] of output) {
  const target = join(root, path);
  if (process.argv.includes("--write")) {
    writeFileSync(target, text);
    continue;
  }
  const current = readFileSync(target, "utf8").replaceAll("\r\n", "\n");
  const matches = path.endsWith(".json")
    ? JSON.stringify(JSON.parse(current)) === JSON.stringify(JSON.parse(text))
    : current === text;
  if (!matches) throw new Error("Outdated " + path);
}
console.log("Verified", rules.length, "behaviors across both repositories.");
