import { concepts, searchScore } from "./language.mjs";
import { runPanel } from "./runs.js";

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const all = "All modules";
let moduleName = all;
let tests = [];
let groups = [];
let rules = [];
let byId = new Map();
let scope = "";
let version = "";
let selected = "";
let loading = false;
let generation = 0;

const runs = runPanel({
  el,
  getVersion: () => version,
  lookup: (id) => byId.get(id),
  openTest: (t) => navigate(t),
});
function choice(title, label, active, action) {
  const button = el("button");
  button.type = "button";
  button.setAttribute("aria-pressed", String(active));
  button.append(el("span", title), el("small", label));
  button.onclick = action;
  return button;
}

function render(preferred) {
  const query = $("search").value.trim().toLowerCase();
  const words = concepts(query);
  const scores = new Map(tests.map((t) => [t.id, searchScore(t, query, words)]));
  $("scope").hidden = !scope;
  $("scope").textContent = scope + "  ×";
  const mode = $("notes").value;
  const filtered = tests.filter(
    (t) =>
      (!$("layer").value || t.layer === $("layer").value) &&
      (!$("quality").value || t.quality === $("quality").value) &&
      (!mode ||
        (mode === "dynamic" && t.dynamic) ||
        mode === t.documentation ||
        (mode === "incomplete" && !t.complete)) &&
      (!scope || scope === t.module + " / " + t.behavior) &&
      scores.get(t.id) > 0,
  );
  if (query) filtered.sort((a, b) => scores.get(b.id) - scores.get(a.id));
  const counts = new Map([[all, filtered.length]]);
  for (const test of filtered) counts.set(test.module, (counts.get(test.module) ?? 0) + 1);
  const names = [...new Set(tests.map((t) => t.module))].sort();
  if (!names.includes(moduleName)) moduleName = all;
  $("modules").replaceChildren(
    ...[all, ...names].map((name) =>
      choice(name, counts.get(name) ?? 0, moduleName === name, () => {
        moduleName = name;
        scope = "";
        render();
      }),
    ),
  );
  const matches = filtered.filter((t) => moduleName === all || t.module === moduleName);
  $("matches").textContent = moduleName + " · " + matches.length.toLocaleString();
  if (matches.length)
    $("matches").append(
      el(
        "small",
        " · " +
          matches.filter((t) => t.documentation === "written").length.toLocaleString() +
          " written · " +
          matches.filter((t) => t.summary).length.toLocaleString() +
          " derived",
      ),
    );
  const results = $("results");
  results.replaceChildren();
  results.scrollTop = 0;
  let offset = 0;
  const current = matches.find((t) => t.id === preferred) ?? matches[0];
  function more() {
    const start = offset;
    offset += 100;
    for (const t of matches.slice(start, offset)) {
      const button = choice(
        (t.quality === "Deprecated" ? "Deprecated · " : "") + t.title,
        t.quality +
          " · " +
          t.layer +
          "  /  " +
          t.feature +
          (t.params.length ? " · " + t.params.join(", ") : ""),
        t === current,
        () => {
          results.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
          button.setAttribute("aria-pressed", "true");
          select(t);
          if (matchMedia("(max-width: 800px)").matches) $("detail").scrollIntoView();
        },
      );
      results.append(runs.row(t, button));
    }
    if (offset < matches.length) {
      const next = el("button", "Show more tests", "more");
      next.onclick = () => {
        next.remove();
        more();
      };
      results.append(next);
    }
  }
  const index = matches.indexOf(current);
  offset = Math.max(0, Math.floor(index / 100) * 100);
  if (offset > 0) {
    const previous = el("button", "Show earlier tests", "more");
    previous.onclick = () => {
      previous.remove();
      results.replaceChildren();
      offset = 0;
      more();
    };
    results.append(previous);
  }
  more();
  const active = results.querySelector('[aria-pressed="true"]');
  if (active && preferred)
    results.scrollTop = active.getBoundingClientRect().top - results.getBoundingClientRect().top;
  if (!current) results.append(el("p", "No matches. Try another module or clear a filter."));
  select(current);
}

function explain(assertion) {
  const match = assertion.match(/^expect\(([\s\S]+?)\)\.(not\.)?(to\w+)\(([\s\S]*)\)$/);
  if (!match) return assertion;
  const [, subject, negative, matcher, value] = match;
  const verbs = {
    toBe: "equal",
    toEqual: "equal",
    toStrictEqual: "strictly equal",
    toContain: "contain",
    toHaveLength: "have length",
    toBeVisible: "be visible",
    toBeHidden: "be hidden",
    toBeDisabled: "be disabled",
    toBeEnabled: "be enabled",
    toBeNull: "be null",
    toBeDefined: "be defined",
    toBeUndefined: "be undefined",
    toBeTruthy: "be truthy",
    toBeFalsy: "be falsy",
    toHaveURL: "have URL",
    toHaveText: "have text",
    toHaveValue: "have value",
    toBeInTheDocument: "be in the document",
    toHaveBeenCalled: "have been called",
    toHaveBeenCalledWith: "have been called with",
    toHaveBeenCalledTimes: "have this call count:",
    toHaveCount: "have count",
    toMatch: "match",
    toMatchObject: "match the fields in",
    toThrow: "throw",
  };
  if (!Object.hasOwn(verbs, matcher)) return assertion;
  return (
    subject + " should " + (negative ? "not " : "") + verbs[matcher] + (value ? " " + value : "")
  );
}

async function select(test) {
  const request = ++generation;
  const detail = $("detail");
  selected = test?.id ?? "";
  history.replaceState(null, "", selected ? "#" + selected : location.pathname);
  detail.scrollTop = 0;
  detail.replaceChildren(
    el("p", test ? "Loading test…" : "Select a test to see its checks and source."),
  );
  if (!test) return;
  try {
    const response = await fetch("/" + test.id);
    if (!response.ok) throw new Error();
    const t = await response.json();
    if (request !== generation) return;
    detail.replaceChildren(
      el("div", t.module + "   /   " + t.layer + "   /   " + t.framework, "crumb"),
      el("h3", t.title),
    );
    detail.append(runs.actions(t));
    if (!t.summary) detail.append(el("p", t.feature, "feature"));
    detail.append(
      el(
        "p",
        t.quality === "Screened"
          ? "Screened · Automated checks only"
          : t.quality === "Reviewed"
            ? t.reviewNote
              ? "Reviewed · Test contract"
              : "Reviewed against linked behaviors"
            : t.quality,
        t.quality === "Deprecated" ? "notice" : "feature",
      ),
    );
    if (t.docs.deprecated) detail.append(el("p", t.docs.deprecated, "notice"));
    if (t.reviewNote) detail.append(el("p", t.reviewNote));
    for (const concern of t.concerns) detail.append(el("p", concern, "notice"));
    if (t.replacementId)
      detail.append(el("h2", "Active replacement"), linkTo(byId.get(t.replacementId)));
    if (t.flags.length) detail.append(el("p", "Declared with " + t.flags.join(", "), "notice"));
    if (t.dynamic)
      detail.append(
        el(
          "p",
          "Dynamic declaration. The runner may generate multiple cases at runtime.",
          "notice",
        ),
      );
    if (t.params.length) detail.append(el("pre", t.params.join("\n"), "params"));
    if (t.summary) {
      detail.append(el("h2", "Source-derived explanation"), el("p", t.summary.context));
      if (t.summary.setup.length)
        detail.append(el("p", "Setup calls — " + t.summary.setup.join(", "), "feature"));
      if (t.summary.actions.length)
        detail.append(el("p", "Operations — " + t.summary.actions.join(" → "), "feature"));
      if (t.summary.explanation) detail.append(el("p", t.summary.explanation));
      if (t.summary.checks.length)
        detail.append(el("p", "Expected values — " + t.summary.checks.join(" · ")));
      else if (!t.summary.explanation && t.assertions.length)
        detail.append(el("p", explain(t.assertions[0]), "preview"));
    } else if (!test.complete)
      detail.append(
        el(
          "p",
          t.documentation === "stale"
            ? "Implementation changed. Review the scenario against the current source."
            : "Scenario notes are missing or incomplete.",
          "notice",
        ),
      );
    for (const key of ["given", "when", "then", "why"]) {
      if (t.docs[key])
        detail.append(el("h2", key[0].toUpperCase() + key.slice(1)), el("p", t.docs[key]));
    }
    if (t.reviews.length) {
      detail.append(el("h2", "Implemented behaviors"));
      for (const review of t.reviews) {
        const link = el(
          "a",
          review.status + " · " + review.title + " · line " + review.line + " ↗",
        );
        link.href = review.url;
        detail.append(link, el("p", review.reason));
      }
    }
    if (t.quality !== "Deprecated") related(detail, test);
    detail.append(el("h2", "Checks in this test"));
    const list = el("ul");
    for (const assertion of t.assertions) list.append(el("li", explain(assertion)));
    detail.append(
      list.children.length
        ? list
        : el("p", "No direct expect calls found. Check the source for helper assertions."),
    );
    const link = el("a", t.sourceFile + ":" + t.line + " ↗");
    link.href = t.url;
    link.title = "Open in VS Code";
    detail.append(el("h2", "Source"), link);
    if (t.file !== t.sourceFile) detail.append(el("p", "Registered in " + t.file));
    detail.append(el("pre", t.code, "code"));
  } catch {
    if (request === generation)
      detail.replaceChildren(el("p", "Could not read this test. Refresh the catalog."));
  }
}

async function refresh() {
  if (loading) return;
  loading = true;
  $("refresh").disabled = true;
  try {
    const response = await fetch("/catalog", {
      headers: version ? { "If-None-Match": version } : {},
    });
    if (response.status === 304) return;
    if (!response.ok) throw new Error();
    const data = await response.json();
    const preferred = selected || location.hash.slice(1);
    groups = data.groups;
    rules = data.rules;
    tests = data.tests.map((t) => ({
      ...t,
      complete: ["written", "derived"].includes(t.documentation),
      index: [
        t.title,
        t.module,
        t.feature,
        t.behavior,
        t.quality,
        t.file,
        t.framework,
        t.layer,
        ...Object.values(t.docs),
        ...t.steps,
        ...(t.summary?.checks ?? []),
        ...t.params,
      ]
        .join(" ")
        .toLowerCase(),
    }));
    byId = new Map(tests.map((t) => [t.id, t]));
    for (const t of tests) {
      t.terms = new Set(concepts(t.index));
      t.focus = new Set(concepts(t.title + " " + t.feature));
    }
    tests.sort((a, b) => a.module.localeCompare(b.module) || a.feature.localeCompare(b.feature));
    const layer = $("layer").value;
    $("layer").replaceChildren(
      new Option("All layers", ""),
      ...[...new Set(tests.map((t) => t.layer))].sort().map((name) => new Option(name, name)),
    );
    $("layer").value = layer;
    $("status").textContent =
      tests.length.toLocaleString() +
      " entries across " +
      data.files +
      " files · " +
      tests.filter((t) => t.dynamic).length +
      " dynamic · Run history stays on this computer";
    if (data.warnings.length) {
      const warnings = el("details");
      warnings.append(
        el("summary", data.warnings.length + " discovery warnings"),
        el("pre", data.warnings.join("\n")),
      );
      $("status").append(warnings);
    }
    version = data.version;
    runs.refresh();
    render(preferred);
    if ($("report").open) report();
  } catch {
    version = "";
    $("status").textContent = "Catalog unavailable. Check the local server and refresh.";
  } finally {
    loading = false;
    $("refresh").disabled = false;
  }
}
$("search").oninput = () => render();
$("layer").onchange = () => render();
$("notes").onchange = () => render();
$("quality").onchange = () => render();
$("refresh").onclick = refresh;
setInterval(() => {
  if (!document.hidden) refresh();
}, 10000);
refresh();

function navigate(test, group = "") {
  $("report").close();
  $("search").value = "";
  $("layer").value = "";
  $("notes").value = "";
  $("quality").value = "";
  moduleName = test?.module ?? all;
  scope = group;
  render(test?.id);
  if (matchMedia("(max-width: 800px)").matches) $(test ? "detail" : "browser").scrollIntoView();
}
function linkTo(test) {
  const button = el("button", test.title, "result-link");
  button.type = "button";
  button.append(
    el("small", test.layer + " · " + test.sourceFile.split("/").pop() + ":" + test.line),
  );
  button.onclick = () => navigate(test);
  return button;
}
function related(detail, t) {
  const group = t.module + " / " + t.behavior;
  const peers = tests.filter(
    (other) =>
      other.quality !== "Deprecated" &&
      other.id !== t.id &&
      other.module === t.module &&
      other.behavior === t.behavior,
  );
  const button = el("button", t.behavior + " · " + (peers.length + 1) + " tests ↗", "topic");
  button.type = "button";
  button.onclick = () => navigate(t, group);
  detail.append(button);
  if (t.duplicates.length) {
    const duplicates = el("details");
    duplicates.append(el("summary", "Possible duplicates · " + t.duplicates.length));
    for (const id of t.duplicates) duplicates.append(linkTo(byId.get(id)));
    detail.append(duplicates);
  }
  const ranked = peers
    .map((other) => {
      const overlap = [...other.focus].filter((word) => t.focus.has(word)).length;
      return { other, score: overlap / Math.sqrt(Math.max(1, t.focus.size * other.focus.size)) };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score);
  const suggestions = new Map();
  for (const { other } of ranked)
    if (!suggestions.has(other.layer)) suggestions.set(other.layer, other);
  if (!suggestions.size) return;
  const section = el("details");
  section.append(el("summary", "Related tests by layer · " + suggestions.size));
  for (const other of suggestions.values()) section.append(linkTo(other));
  detail.append(section);
}

function report() {
  const mode = $("view").value;
  const phrase = $("find").value.trim().toLowerCase();
  const matches = (text) => text.toLowerCase().includes(phrase);
  const rows = $("rows");
  rows.replaceChildren();
  let count = 0;
  let method = "";
  if (mode === "groups") {
    method =
      "Select a behavior to see its tests. Counts reflect declarations and expanded cases. An empty layer may be intentional.";
    const layers = [...new Set(tests.map((t) => t.layer))].sort();
    const table = el("table");
    const headings = el("tr");
    for (const name of ["Module and behavior", ...layers]) headings.append(el("th", name));
    table.append(headings);
    for (const group of groups) {
      if (!matches(group.key)) continue;
      count++;
      const row = el("tr");
      const cell = el("td");
      const button = el("button", group.key, "result-link");
      button.onclick = () => navigate(undefined, group.key);
      cell.append(button);
      row.append(cell);
      for (const layer of layers) row.append(el("td", group.layers[layer] ?? "—"));
      table.append(row);
    }
    rows.append(table);
  } else if (mode === "deprecated" || mode === "attention") {
    method =
      mode === "deprecated"
        ? "Still runnable. Excluded from coverage totals, related tests and requirement evidence."
        : "Review the context before retiring a case. A helper can enforce a valid assertion.";
    for (const t of tests) {
      if (
        t.quality !== (mode === "deprecated" ? "Deprecated" : "Needs review") ||
        !matches(t.index)
      )
        continue;
      const row = el("div", undefined, "rule");
      row.append(linkTo(t), el("p", [t.docs.deprecated, ...t.concerns].filter(Boolean).join(" ")));
      if (t.replacementId)
        row.append(el("strong", "Replacement"), linkTo(byId.get(t.replacementId)));
      rows.append(row);
      count++;
    }
  } else if (mode === "duplicates") {
    method =
      "Candidates share a module, title, parameters and assertion patterns at different source locations. Compare setup and intent before deciding whether they overlap.";
    const shown = new Set();
    for (const t of tests) {
      if (!t.duplicates.length || shown.has(t.id) || !matches(t.index)) continue;
      const group = el("div", undefined, "rule");
      group.append(el("strong", t.module + " / " + t.behavior));
      for (const id of [t.id, ...t.duplicates]) {
        shown.add(id);
        group.append(linkTo(byId.get(id)));
      }
      rows.append(group);
      count++;
    }
  } else {
    method =
      "Selected behaviors come from current code. Evidence comes from inspected assertions. Possible matches are suggestions only. Missing means the review found no direct proof of the stated rule.";
    const states = {
      gaps: "Missing",
      partial: "Partial",
      covered: "Covered",
      pending: "Needs review",
    };
    for (const rule of rules) {
      if (
        (states[mode] && rule.status !== states[mode]) ||
        !matches(rule.title + " " + rule.sources.map((s) => s.path).join(" ") + " " + rule.rule)
      )
        continue;
      count++;
      const group = el("div", undefined, "rule");
      group.append(
        el("strong", rule.status + " · " + rule.title),
        el("p", rule.rule),
        el("p", rule.reason, "feature"),
      );
      for (const source of rule.sources) {
        const link = el(
          "a",
          source.path +
            " · line " +
            source.line +
            (source.changed ? " (changed or missing)" : "") +
            " ↗",
        );
        link.href = source.url;
        const paragraph = el("p");
        paragraph.append(link);
        group.append(paragraph);
      }
      if (rule.evidence.length) {
        const evidence = el("details");
        evidence.append(el("summary", "Inspected tests · " + rule.evidence.length));
        for (const id of rule.evidence) evidence.append(linkTo(byId.get(id)));
        group.append(evidence);
      }
      if (rule.candidates.length) {
        const candidates = el("details");
        candidates.append(el("summary", "Possible matches · " + rule.candidates.length));
        for (const id of rule.candidates) candidates.append(linkTo(byId.get(id)));
        group.append(candidates);
      } else if (!rule.evidence.length) group.append(el("small", "No close match found"));
      rows.append(group);
    }
  }
  $("method").textContent = count.toLocaleString() + " results · " + method;
  rows.scrollTop = 0;
}
$("insights").onclick = () => {
  report();
  $("report").showModal();
};
$("close").onclick = () => $("report").close();
$("view").onchange = report;
$("find").oninput = report;
$("scope").onclick = () => {
  scope = "";
  render(selected);
};
