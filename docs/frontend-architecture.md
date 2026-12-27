# Frontend Architecture — Feature-Sliced Design (how to add UI)

> **Read this before adding or moving any UI code.** It is the operational
> guide for both humans and AI agents. The *why* is in
> [`docs/adr/0001-frontend-fsd-architecture.md`](adr/0001-frontend-fsd-architecture.md).
> For the TypeScript style, load the `coding-standards` skill; for how UI
> *looks*, load the `edara-hrms-ui` skill. This doc governs **where code goes**.

We use a **pragmatic, minimal [Feature-Sliced Design](https://fsd.how)**.
The [operation ledger](../contracts/ui-operation-ledger.json) records each mounted
consumer and explains the two exceptions for health and public lead intake.
See [the reachability check](s12-legacy-removal-reachability.md) and
[Company email diagnostics](company-email-diagnostics.md). Company and Platform
use separate sessions, clients and identity cache roots. Delegated support uses
its own operation audience under Platform identity and a live
[Access Session](s11-platform-access-sessions.md).

Platform pages use `requestPlatformOperation`/`platformQueryKey`; Company pages use `requestCompanyOperation`/`companyReadQuery`. Mutations reconcile refused authority through their audience recovery helpers. Root-reserved actions additionally require the current `SUPER_ADMIN` role. Rendered email HTML stays in `shared/ui/email-preview-frame` with sanitisation, an empty sandbox and deny-all CSP. Future workflows need a published owning contract and reviewed reachability before mounting.

The guiding rule is FSD's own: **start in `pages/`, extract downward only when
the same code is *already* used in more than one place.** When unsure, keep it
in the page.

---

See the [architecture checks and cleanup guide](architecture.md) for enforced rules,
the existing-code baseline and examples of migrating a view without changing behavior.

## 1. The layers we use

Imports may only point **downward** in this list. Never sideways between two
slices on the same layer, never upward.

```
app       → routing, providers, global styles, route guards. No business logic.
pages     → one slice per screen. Owns its UI, forms, modals, data-fetching hooks.
widgets   → large composite blocks reused across many pages. Today: app shell only.
features  → a reusable user interaction used in 2+ places. Today: auth forms and
            the Audit Trail filter bar, which both portals render, and the safe Platform Company registry form shared by create and edit.
            Exception: dev-only tooling (`features/dev-*`, mounted from `app` behind
            `import.meta.env.DEV`) may live here with a single consumer.
shared    → infrastructure with NO business logic: ui kit, lib, api client,
            auth/session, i18n and config. Organised by segment, no slices.
```

**We do not use an `entities` layer.** Domain types come from the backend's
generated OpenAPI contracts in `contracts/generated/`, exposed through `shared/api` (see §5). This is a deliberate
decision — do not create `entities/`.

### Target tree

```
contracts/
  generated/          # generated Company, Platform, delegated and public modules
  provenance.json     # operation key to generated filename
  ui-operation-ledger.json  # operation key to handwritten consumers
src/
  app/
    routes/            # TanStack routesDirectory — thin route files only
      __root.tsx
      plans/index.tsx
      company_/  platform_/   # credential routes outside authenticated shells
      platform/
        route.tsx      # platform portal shell (layout)
        companies/index.tsx        $publicId.tsx
        leads/index.tsx            $publicId.tsx
        dashboard/index.tsx  audit/  plans/  subscriptions/  access-sessions/
      company/
        route.tsx      # company portal shell
        dashboard/index.tsx
    providers/         # QueryClientProvider, RouterProvider, i18n + theme runtime
    guards/            # route guards (auth/permission gating)
    styles/globals.css
  main.tsx
  pages/
    public-plans/  audience-auth/  audience-password/  account/
    platform/{companies,company-detail,leads,lead-detail,audit,plans,subscriptions,access-session}/
    company/dashboard/
    refusal/            # audience recovery and the Platform workspace home
  widgets/
    app-shell/
  features/
    auth/
    audit-filters/     # the filter bar both Audit Trails render
  shared/
    ui/  lib/
    api/               # handwritten clients, runtime and friendly operation names
    auth/              # token/session store, permission checks
    i18n/  config/
```

### A slice's inside (segments)

Every slice in `pages/`, `widgets/`, `features/` is a folder with these
optional segments and **one `index.ts` public API**:

```
pages/platform/companies/
  ui/            # components: the page + its modals, forms, table rows
  api/           # React Query hooks that call the backend for THIS slice
  model/         # slice-local types, zod schemas, small state, derived logic
  lib/           # slice-local helpers
  index.ts       # PUBLIC API — the only file outsiders may import from
```

Use whatever segments you need; a tiny page may be just `ui/` + `index.ts`.

---

## 2. The four hard rules (Steiger enforces these)

1. **Import downward only.** `app → pages → widgets → features → shared`.
2. **No cross-slice imports.** `pages/platform/leads` must not import from
   `pages/platform/companies`. If they must share, push the shared bit down to
   `shared/` (or, rarely, a `feature`/`widget`) — never sideways.
3. **Enter every slice through its `index.ts`.** Import
   `from "@/pages/platform/companies"`, never
   `from "@/pages/platform/companies/ui/CompaniesTable"`.
4. **No business logic in `shared/`.** `shared/` is infrastructure only.
   Domain rules live in the page/feature that owns them.

### Portal isolation (important)

`platform/*` and `company/*` are **separate worlds** that will one day be split
into separate apps. **They must never import from each other.** Anything
genuinely common goes to `shared/`. Each portal has its own shell widget/route.

### File naming

Use **domain-based, kebab-case** names, not technical-role names.
`model/company.ts` ✅ — not `model/types.ts` / `utils.ts` / `fixtures.ts` ❌.

---

## 3. Where does my new code go? (decision tree)

1. **Is it a whole screen / route?** → a new slice in `pages/<portal>/<name>/`,
   wired by a thin route file (see §4). *Default answer for most work.*
2. **Is it used by only this one screen** (a modal, form, table, chart on that
   page)? → keep it *inside that page slice* (`pages/.../ui/`). Do **not**
   pre-extract to `widgets`/`features`.
3. **Is it a generic, business-logic-free UI primitive** (button, input, card,
   dialog)? → `shared/ui/`.
4. **Is it a pure utility** (format date, debounce, classnames)? → `shared/lib/`.
5. **Is it API-client plumbing** (the ky instance, query client, error mapping,
   the generated schema)? → `shared/api/`.
6. **Is it a token/session/permission concern?** → `shared/auth/`. Sharing work
   between the browser's open tabs → `shared/browser/`.
7. **Is it a large composite block *already* rendered on multiple pages?** →
   `widgets/`. (Today only the app shell qualifies.)
8. **Is it a complete interaction *already* used in 2+ places** (e.g. the
   change-password form used in both a page and a forced-change modal)? →
   `features/`.

> **Golden rule:** when in doubt, keep it in the page. Extraction is a whole-app
> decision; the bar is "already reused," not "might be reused."

---

## 4. Routing: thin files that render pages

We use **directory-based** TanStack Router, `routesDirectory: "src/app/routes"`.
A route file owns **only** route config (params, search schema, loaders,
layout nesting) and renders a page from `@/pages/*`. No screen logic lives in a
route file.

```tsx
// src/app/routes/platform/companies/index.tsx
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { PlatformCompaniesPage } from "@/pages/platform/companies";

const searchSchema = z.object({
  q: z.string().max(120).optional().catch(undefined),
  page: z.coerce.number().int().min(1).catch(1),
});

export const Route = createFileRoute("/platform/companies/")({
  validateSearch: searchSchema.parse,
  component: PlatformCompaniesPage,
});
```

- `route.tsx` inside a folder = that folder's layout/shell (e.g.
  `platform/route.tsx` is the platform portal shell).
- `$publicId.tsx` = a dynamic segment.
- `__root.tsx` = the app root.
- The generated `routeTree.gen.ts` is committed output — never edit by hand.

---

## 5. Types come from the backend, not by hand

Keep generated API modules in `contracts/generated/`. The generator replaces audience
directories on every run. The handwritten parser and its tests belong in
`src/shared/api/contracts/contract-runtime.ts` and its colocated tests. Shared adapters
use `@/generated/<audience>/<operation>` and expose named operations through
`@/shared/api`. Preserve the separate public entry point and lazy imports.
Only shared infrastructure imports generated modules directly, including type-only
and lazy imports. Pages consume named operations via their slice's `api/` code.
Views call slice queries or commands. Keep transport calls out of rendering code.

Use `shared/api/operations/` for named, audience-specific operation maps. Request
execution, audience clients and identity-aware request wrappers live in
`shared/api/transport/`. Query clients live in `cache/`, access projections and
refusal recovery hooks in `access/`, and error interpretation in `errors/`.
Use `@/shared/api` for authenticated consumers and `@/shared/public-api` for
public consumers. Internal modules import the specific file they depend on.

For a field change, search `contracts/ui-operation-ledger.json` by HTTP method
and path for the caller and `contracts/provenance.json` for the generated file.
VS Code excludes generated API modules and OpenAPI snapshots from routine searches.
Turn off **Use Exclude Settings and Ignore Files** to search those files directly.

The backend owns the domain. **Do not hand-roll `Company`, `Lead`,
`SubscriptionStatus`, … in a slice.** Generate them:

Regenerate the audience artifacts from the vendored contract with `bun run openapi:audiences`. `bun run openapi:gen` additionally refreshes the vendored snapshot and audit metadata. `bun run openapi:check` checks provenance, deterministic generation and bilingual audit labels.

Derive request and response types from the owning operation module or its public audience export. Never import a combined runtime contract into UI. A generated operation owns its request/response validation, audience and authorization metadata; the typed audience transport executes it. This is why we need no `entities` layer.

Use `OperationInput<typeof operation>` for caller inputs and
`OperationResult<typeof operation>` for parsed success values. For example,
Company Jobs uses `OperationInput<typeof operations.createJob>["body"]` for
its draft. Company Setup shares its response type with the Dashboard through
the Company organization operation map. The result helper includes all
declared success bodies. Read the status-specific schema directly when a
caller needs to distinguish between success statuses.

Backend↔frontend ownership map:

| Backend context | Frontend slice(s)                         |
| --------------- | ----------------------------------------- |
| auth / rbac     | `pages/audience-auth`, `audience-password`, `account`, `features/auth`, `shared/auth` |
| companies       | `pages/platform/companies`, `company-detail` |
| leads           | `pages/platform/leads`, `lead-detail`        |
| plans           | `pages/platform/plans`                       |
| audit           | `pages/platform/audit`                        |
| company registry / activation / subscription / setup | `pages/company/dashboard`, `profile`, `setup` |

Per-slice **React Query hooks** (`useCompanies`, `useCreateLead`) live in that
slice's `api/` segment and consume the generated types + the shared client.

---

## 6. Worked example — add an "Platform → Departments" screen

1. **Slice:** create `src/pages/platform/departments/` with `ui/`, `api/`,
   `index.ts`.
2. **Contract:** require a published Platform departments operation, regenerate its audience artifact, and derive types from that operation. Keep unpublished workflows unmounted.
3. **Data:** `api/departments.ts` → `useDepartments()` React Query hook using
   the generated operation and `requestPlatformOperation` with an identity-scoped query key.
4. **UI:** `ui/PlatformDepartmentsPage.tsx` (plus any modal/form in the same
   `ui/`). Build it with `edara-hrms-ui` primitives from `@/shared/ui`.
5. **Public API:** `index.ts` → `export { PlatformDepartmentsPage } from "./ui/PlatformDepartmentsPage";`
6. **Route:** `src/app/routes/platform/departments/index.tsx` — thin, renders
   `PlatformDepartmentsPage` from `@/pages/platform/departments`.
7. **Verify:** `bun run typecheck && bun run lint && bun run test`. `lint`
   includes Steiger, which will fail if you crossed a layer or skipped a
   public API.

---

## 7. Checklist before you commit UI

- [ ] Screen lives in `pages/<portal>/<name>/`, entered via its `index.ts`.
- [ ] No cross-slice or upward imports; no `platform ↔ company` import.
- [ ] Single-use blocks stayed in the page (didn't pre-extract to widgets/features).
- [ ] Domain types and validators come from the owning generated operation.
- [ ] `bun run architecture:check` passes and resolved baseline entries have been removed.
- [ ] Route file is thin (config + render page only).
- [ ] Domain-based kebab-case filenames (no `types.ts`/`utils.ts`).
- [ ] `bun run typecheck && bun run lint && bun run test` all green.

---

## 8. Enforcement

Use these checks together when reviewing a change.

| Concern | Owner | Blocking? |
| ------- | ----- | --------- |
| Formatting | **`bun fmt` / `bun lint`** | ✅ `bun run lint` |
| Imports (unused, `import type`, ordering) | **`bun fmt` / `bun lint`** | ✅ `bun run lint` |
| General TS correctness (`noExplicitAny`, unused vars) | **`bun fmt` / `bun lint`** | ✅ `bun run lint` |
| FSD layers / public API / portal isolation | **Steiger** | ✅ `bun run lint` |
| Generated imports, raw clients, transport calls in views, generic filenames | **Architecture checker** | ✅ `bun run architecture:check` |
| Snapshot drift and operation ownership | **Contract scripts** | ✅ `bun run openapi:check` and `bun run contract:check` |
| React hooks (deps, rules-of-hooks) | **react-doctor** | ⚪ advisory scan |
| Accessibility | **react-doctor** | ⚪ advisory scan |
| React perf / component health | **react-doctor** | ⚪ advisory scan |

- **`bun fmt` / `bun lint`** — formatter + general TS linter, configured in `bunfig.toml`
  (`[fmt]`, `[lint]`). Run them with `bun run format` / `bun run lint` (the scripts pass
  `--no-script`, because a package.json script named `fmt`/`lint` shadows the built-in
  when calling `bun fmt`/`bun lint` directly). They **own no React/a11y rules** so they
  cannot overlap react-doctor: the `react/*` and `react-hooks/*` rule sets are turned off in
  `[lint.rules]`. Severity policy: prefer `error` or `off`; a non-blocking warning is
  noise that never gets fixed. There is no Bun language server — format with
  `bun fmt` (or `bun run format`) rather than on-save in the editor.
- **Steiger** — the FSD architecture linter. Checks import direction, public-API
  violations, `insignificant-slice`, `excessive-slicing`. Runs in `bun run lint`
  after `bun lint` and `bun fmt --check`.
- **react-doctor** — the sole owner of React semantics (hooks, a11y, perf,
  component health). Run as an advisory scan after frontend work
  (`bun run doctor` / `react-doctor`), **not** in the blocking gate. Do not add a
  React or a11y rule to `bun lint` — it belongs here.
- **TypeScript** checks typed consumers against the current snapshot. Runtime validators
  check actual payloads. Neither check establishes whether the snapshot is current.

> **Rule for agents:** if a lint concern is React-specific or accessibility,
> it is react-doctor's — never re-add it to `bun lint`. If it is formatting or plain
> TypeScript, it is `bun fmt`/`bun lint`'s. If it is file placement or import direction, it is
> Steiger's. This disjoint split is deliberate; keeping it is what makes the
> three tools collaborate without conflict.

---

## 9. Glossary

- **Layer** — one of `app / pages / widgets / features / shared`. Fixed set,
  fixed import order.
- **Slice** — a self-contained unit inside a layer (one screen in `pages`, one
  block in `widgets`). Has a public API.
- **Segment** — a folder inside a slice grouping code by technical role:
  `ui / api / model / lib`.
- **Public API** — a slice's `index.ts`; the only import surface outsiders may
  use.
- **Portal** — one of the two isolated worlds: **Platform** (operator CRM/SaaS
  management) and **Company** (tenant/employee app). See root `CONTEXT.md` for
  the domain language. Portals never import each other.
- **Reachable consumer** — a production request consumer mounted through runtime imports from the HTML entry, with explicit operation ownership in the reviewed ledger.
