# HRMS Frontend

## Coding standards — always

Before writing, editing, or reviewing any TypeScript in this repo, load the **`coding-standards`** skill (`.claude/skills/coding-standards/`) — the single source of truth for naming, types, language rules, modules, and comments. Start at `SKILL.md`; the frontend specifics are in `FRONTEND.md`.

For how the **UI** looks and how components are built (primitives, layout, tokens, theming, RTL, accessibility), use the **`edara-hrms-ui`** skill. The two compose: `edara-hrms-ui` for the component, `coding-standards` for the TypeScript inside it.

## Architecture — where code goes (always, before adding UI)

Read [the architecture checks and cleanup guide](docs/architecture.md). Keep generated
imports in shared adapters and calls to the audience transport in the owning slice's
`api/` segment. Use `bun run architecture:check` before handoff. Remove resolved baseline
rows in the same change. Never add or transfer exceptions. Update instructions and scanner
tests together when rules change.

This frontend uses a minimal **Feature-Sliced Design**. Before creating, moving, or importing any UI code, read **[`docs/frontend-architecture.md`](docs/frontend-architecture.md)** — it is the source of truth for layers (`app / pages / widgets / features / shared`, no `entities`), the import rules Steiger enforces, thin directory-based routing, portal isolation (`platform` ↔ `company` never cross), and generating domain types from the backend OpenAPI schema. The rationale is in [`docs/adr/0001-frontend-fsd-architecture.md`](docs/adr/0001-frontend-fsd-architecture.md). When in doubt, keep code in its `pages/` slice.
