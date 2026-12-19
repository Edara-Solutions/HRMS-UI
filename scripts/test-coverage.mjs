import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const digest = (text) =>
  createHash("sha256").update(text.replaceAll("\r\n", "\n")).digest("hex");
export function verify(manifest, previous, read) {
  const errors = [];
  const ids = new Set(manifest.behaviors.map((b) => b.id));
  if (!ids.size || ids.size !== manifest.behaviors.length)
    errors.push("Empty or duplicate behavior index.");
  for (const prior of previous.behaviors) {
    if (!ids.has(prior.id)) errors.push("Removed reviewed behavior: " + prior.statement);
  }
  for (const behavior of manifest.behaviors) {
    if (!behavior.files.length) errors.push("Missing evidence: " + behavior.statement);
    for (const path of behavior.files) {
      if (!Object.hasOwn(manifest.files, path)) errors.push("Untracked file: " + path);
    }
  }
  for (const [path, expected] of Object.entries(manifest.files)) {
    if (
      !/^(src|contracts|drizzle|tests|scripts)\//.test(path) ||
      path.includes("..") ||
      path.includes("\\")
    )
      throw new Error("Invalid coverage path");
    try {
      if (digest(read(path)) === expected) continue;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    errors.push(
      "Recheck " +
        path +
        " for " +
        manifest.behaviors
          .filter((b) => b.files.includes(path))
          .map((b) => b.statement)
          .join(" / "),
    );
  }
  return errors;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const file = "docs/test-coverage.json";
  const read = (path) => readFileSync(path, "utf8");
  const manifest = JSON.parse(read(file));
  const base = process.env.TEST_DOCS_BASE || "HEAD";
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
  const previous =
    !/^0+$/.test(base) && git("ls-tree", "--name-only", base, "--", file).trim()
      ? JSON.parse(git("show", base + ":" + file))
      : { behaviors: [] };
  const errors = verify(manifest, previous, read);
  if (errors.length)
    throw new Error(
      errors.join("\n") +
        "\nReinspect the source and tests, then run the explorer coverage sync with both repositories present.",
    );
  console.log("Verified", manifest.behaviors.length, "reviewed behaviors in this checkout.");
}
