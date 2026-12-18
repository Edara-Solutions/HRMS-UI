# UI architecture checks and incremental cleanup

Use [the frontend architecture guide](frontend-architecture.md) for layer direction, routing, portals and public exports. Start in the owning slice. Add a feature or widget when a second consumer needs the same behavior.

| Change | Where to work |
| --- | --- |
| Find the owner of a route | Search [the ledger](../contracts/ui-operation-ledger.json) for the HTTP method and path. [Provenance](../contracts/provenance.json) maps it to a generated filename. |
| Add a typed operation | Reuse the shared audience map or add the named operation there. Preserve the separate public entry point and delegated transport. |
| Send an HTTP request | Use the audience transport in the slice's `api/` segment. [Company Jobs](../src/pages/company/jobs/api/company-jobs.ts) shows the query key, signal and command pattern. |
| Derive data or validate form state | Use the slice's `model/` or colocate a small projection with its query. Prefer inferred values. Name shared projections at the operation owner only when both consumers mean the same thing. |
| Render and handle interaction | Keep `ui/` focused on presentation. Call the slice's query or mutation. Keep tests beside their owner. |

## Rules for new code

- Keep `@/generated/` imports, including type-only and lazy imports, in shared infrastructure. Never edit `contracts/generated/` by hand. Update the producer or generator and verify the regenerated diff. Keep the handwritten [runtime](../src/shared/api/contracts/contract-runtime.ts) in source.
- Use shared adapters for HTTP. Outside `src/shared/` the checker rejects direct generated references, `ky` imports and direct calls to `fetch`, `window.fetch` or `globalThis.fetch`. It also flags named transport calls in `ui/` segments and TSX files. The [sender list](../scripts/check-architecture.mjs) covers audience requests and commands, public requests and low-level execution. Update it when introducing a sender.
- Derive payloads from the owning operation. Use the request schema's input for caller values and parsed output for results. Keep list rows, detail responses and UI drafts distinct when they have different meanings. Never copy backend domain or database interfaces.
- Name files by responsibility, such as `company-jobs.ts` or `job-form.tsx`. Avoid bare `types`, `utils`, `helpers` and `common` filenames.

## Starting baseline

The initial scan covered 566 production files. All 20 findings across nine files were transport calls in views. For example, [the plan catalogue editor](../src/pages/platform/plans/ui/catalogue-editor.tsx) calls the transport directly. When changing this workflow, extract the request into the Plans slice's `api/`, keep form state in the editor and preserve the identity-scoped key, cancellation, error handling and refresh behavior. Update the reviewed consumer path in the ledger and run `bun run contract:check`. Verify the form and mutation tests before deleting resolved rows.

## Working with existing code

Run these from the repository root.

| Command | When to use it |
| --- | --- |
| `bun run architecture:report` | Before a refactor. Lists current violations and advisory review candidates. It never writes a baseline. |
| `bun run architecture:check` | Before handoff. Fails on a new violation, a duplicate or obsolete baseline row, or an added exemption. |
| `bun run architecture:test` | When changing the checker. Add a failing example and a permitted example for each new rule. |

If the local Vitest executable shim fails, run the same suite directly with
`node node_modules/vitest/vitest.mjs run scripts/check-architecture.test.mjs`.

1. Search [the baseline](architecture-baseline.txt) for the file you are changing. A row covers only the listed rule, source file and dependency or operation. Repeated occurrences have numbered entries. Blank lines and comments can move without changing the allowance.
2. Keep unrelated cleanup separate. For a repair, capture current behavior in a test, change the owner or dependency, then remove only the resolved rows in the same change. A rename that moves a violation requires fixing it. Never regenerate the baseline to make CI green.
3. Run the checker and relevant behavior tests. Review any changed public exports, caller paths and generated diffs. If a rule flags legitimate code, document the precise exception and test the rule change.
4. Local checks use `HEAD`. Set `ARCHITECTURE_BASE` to the target commit to reproduce a PR check. CI compares with the base revision. On first adoption it inspects the corresponding base files to ensure every exemption existed there. Later revisions may only shrink the baseline.

## What the report means

The [checker](../scripts/check-architecture.mjs) parses production TypeScript under `src/`, skipping declarations and test/spec files. Literal module references include import types, re-exports, `require` and lazy imports. It normalizes relative paths and the repository's configured aliases. Computed paths, indirect dependencies and runtime behavior still need review.

The ten highest branch counts are starting points for reading code. Each `if`, case clause, ternary, loop and catch counts once in its own function. The report also groups interfaces and object aliases with at least three matching property declarations. Compare meaning, ownership and change history before sharing a type. Neither metric blocks CI.

The UI scan also skips `src/test/`, the generated route tree and generated audit metadata. Its advisory report found 102 Zod type references reaching into request or response schemas across 42 files at adoption. Keep intentional status-specific projections explicit. For a contract change, also run `bun run openapi:check`, `bun run contract:check`, `bun run quality` and `bun scripts/check-audience-boundaries.mjs` in that order.
