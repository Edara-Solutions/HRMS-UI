import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { concepts } from "./language.mjs";
import { fingerprint } from "./review.mjs";

const topics = {
  Authentication: ["invitation", "logout", "reset", "limit", "password", "session", "login"],
  "People & identity": ["erasure", "assignment", "profile", "employment", "employee", "user"],
  "Access & permissions": ["role", "permission", "owner", "access"],
  "Delegated access": ["diagnostics", "request", "session"],
  "Plans & subscriptions": ["price", "subscription", "trial", "plan"],
  Organization: ["branch", "department", "job", "manager"],
  Leads: ["conversion", "convert", "contact", "status", "lead"],
  Email: ["domain", "template", "delivery", "sender", "preview", "invitation", "reset"],
  "Audit events": ["retention", "erasure", "catalog", "actor", "payload", "record"],
  Companies: ["activation", "setup", "onboarding", "lifecycle", "profile", "company"],
  Notifications: ["routing", "recipient", "feed", "preference"],
  Announcements: ["dispatch", "schedule", "audience"],
};
const labels = {
  invitation: "Invitations",
  logout: "Signing out",
  reset: "Password recovery",
  limit: "Sign-in limits",
  password: "Password changes and policy",
  session: "Session management",
  login: "Signing in",
  erasure: "Identity erasure",
  assignment: "Employee assignments",
  employment: "Employment history",
  employee: "Employee records",
  user: "User accounts",
  role: "Roles",
  permission: "Permissions",
  access: "Access decisions",
  diagnostics: "Support diagnostics",
  request: "Access requests",
  price: "Pricing",
  subscription: "Subscriptions",
  plan: "Plan catalog",
  branch: "Branches",
  department: "Departments",
  job: "Jobs",
  manager: "Reporting lines",
  conversion: "Lead conversion",
  convert: "Lead conversion",
  contact: "Lead contacts",
  status: "Lifecycle transitions",
  lead: "Lead records",
  domain: "Sending domains",
  template: "Email templates",
  delivery: "Email delivery",
  preview: "Email previews",
  actor: "Audit actors",
  payload: "Audit payloads",
  company: "Company records",
  recipient: "Recipients",
  feed: "Notification feed",
};

export function behavior(t) {
  if (t.docs.behavior) return t.docs.behavior;
  const candidates = topics[t.module] ?? [];
  const terms = new Set(concepts(t.feature + " " + t.title + " " + t.file.split("/").pop()));
  const topic = candidates.find((word) => terms.has(word));
  if (topic) return labels[topic] ?? topic[0].toUpperCase() + topic.slice(1);
  return t.feature
    .split(" › ")[0]
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^make /, "")
    .slice(0, 90);
}

function append(map, key, t) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(t);
}

export function enrich(tests) {
  const groups = new Map();
  const duplicates = new Map();
  for (const t of tests) {
    t.behavior = behavior(t);
    const key = t.module + " / " + t.behavior;
    append(groups, key, t);
    const title = t.title.toLowerCase().replace(/\s+/g, " ").trim();
    if (title.length >= 16 && t.assertions.length) {
      const shape = t.assertions
        .map((a) => a.match(/\.(?:not\.)?to\w+\(.*$/s)?.[0].replace(/\s+/g, " "))
        .filter(Boolean);
      if (shape.length) append(duplicates, JSON.stringify([t.module, title, shape, t.params]), t);
    }
    t.duplicates = [];
  }
  for (const group of duplicates.values()) {
    if (group.length < 2) continue;
    for (const t of group)
      t.duplicates = group
        .filter(
          (other) =>
            other.id !== t.id && (t.sourceFile !== other.sourceFile || t.line !== other.line),
        )
        .map((other) => other.id);
  }
  return [...groups]
    .map(([key, items]) => ({
      key,
      module: items[0].module,
      behavior: items[0].behavior,
      layers: Object.fromEntries(
        Object.entries(Object.groupBy(items, (t) => t.layer)).map(([layer, rows]) => [
          layer,
          rows.length,
        ]),
      ),
    }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

export function readRequirements(root, hash, decisions) {
  const revisions = new Map();
  return decisions.map(({ domain, statement, sources, behaviorId }) => {
    const links = sources.map(({ path, line, check }) => {
      const file = join(root, path);
      if (!revisions.has(path)) {
        try {
          const text = readFileSync(file, "utf8");
          hash.update(text);
          revisions.set(path, fingerprint(text));
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
          hash.update("missing:" + path);
          revisions.set(path, null);
        }
      }
      return {
        path,
        line,
        changed: !check || revisions.get(path) !== check,
        url: pathToFileURL(file).href.replace("file:///", "vscode://file/") + ":" + line,
      };
    });
    return {
      domain,
      behaviorId,
      title: domain[0].toUpperCase() + domain.slice(1),
      rule: statement,
      sources: links,
      line: links[0]?.line,
      url: links[0]?.url,
    };
  });
}

const generic = new Set([
  "company",
  "platform",
  "user",
  "employee",
  "must",
  "required",
  "only",
  "api",
  "return",
  "returns",
  "requires",
  "use",
  "using",
  "each",
  "all",
  "same",
  "one",
  "other",
  "any",
  "cannot",
  "never",
  "current",
  "new",
  "no",
  "without",
  "not",
  "before",
  "after",
  "public",
  "id",
  "status",
  "value",
  "request",
  "response",
  "data",
  "system",
  "will",
  "may",
  "also",
  "include",
  "includes",
]);
export function matchRequirements(requirements, tests) {
  const index = new Map();
  for (const t of tests) {
    const terms = concepts(
      [
        t.title,
        t.behavior,
        t.feature,
        t.file,
        ...t.steps,
        ...Object.values(t.docs),
        ...(t.summary?.checks ?? []),
      ].join(" "),
    );
    for (const word of terms) append(index, word, t.id);
  }
  return requirements.map((rule) => {
    const anchors = concepts(rule.domain).filter(
      (w) => !generic.has(w) && !["management", "and", "policy"].includes(w),
    );
    const words = concepts(rule.rule).filter(
      (w) => !generic.has(w) && !anchors.includes(w) && w.length > 2,
    );
    const pool = new Set(anchors.flatMap((w) => index.get(w) ?? []));
    const scores = new Map();
    for (const word of words) {
      for (const id of index.get(word) ?? []) {
        if (anchors.length && !pool.has(id)) continue;
        scores.set(id, (scores.get(id) ?? 0) + 1);
      }
    }
    const candidates = [...scores]
      .filter(([, score]) => score >= Math.min(5, Math.max(2, Math.ceil(words.length * 0.28))))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([id]) => id);
    return { ...rule, candidates };
  });
}
