# Test explorer

With Node 22.17+ or 24+ and the UI dependencies installed, run `bun run test:explore` from `ui`. Open http://127.0.0.1:4399. Set `EXPLORER_PORT` to use another port. Keep `backend` beside `ui` for both projects to appear.

The server only listens on loopback. Browsing only reads files. Choosing Run launches local test code with your development account. Use trusted checkouts. Keep it local because the detail view contains source code.

## Find a behavior

Choose a module, then a layer. Search words match titles, suites, paths, parameters and scenario notes. Clear filters or select All modules to broaden the search. Select a result to read its checks. The file link opens VS Code. Copy the browser URL to share the selection with another developer running the same catalog. Renaming or moving a test may change its link.

Try **Authentication → Written scenarios** for examples across the four main layers. **Source-derived** shows historical examples summarized from suites, parameters, calls and direct assertions. These summaries are generated locally and have not been individually reviewed. **Needs attention** includes incomplete notes and stale explanations. **Review changes** isolates stale entries.

Ask a question such as “What happens when an invitation expires?” Search uses local word families, phrase normalization and relevance ranking. Results are suggestions. It does not send repository content to a language model.

## Run a selection

Choose **Run test** in the detail view or check up to 20 cases across modules and press **Run selected**. Selections survive filtering. **Clear** resets them. The queue runs one case at a time and continues after failures. A batch with an unknown, ambiguous, dynamic or statically skipped name is rejected before it starts. Refresh if the catalog changed.

- Install dependencies in each checkout. Use Node 24 and Bun. UI and backend unit, integration and integration-runner tests use Bun (`bun test`). Backend units load `backend/.env.test`.
- Backend integration uses the guarded `bun run test:int` with a dedicated worker database. Start the isolated test PostgreSQL on port 5433 and verify the isolation line in `bun run env:doctor`. Keep the development database separate. Avoid concurrent explorer servers or integration runs.
- E2E uses the repository Playwright config and Chromium in English and Arabic. Install Chromium and keep port 3000 free so Playwright can start Vite with the correct Platform build flag.
- **Runs** shows queued, running and completed cases. A successful process with no matching test shows **no result**. Unexpected counts require inspection. For a failure, inspect the output, open its test and use **Run again**. If the test changed, the current declaration runs. A changed catalog marks older results. Restarting marks unfinished entries interrupted.
- The last 100 results are stored in `ui/.test-explorer/history.json`, excluded from Git. Failures include a limited output excerpt that may contain fixture data. Keep history private. To clear it, stop the explorer and remove that file.

## Review coverage

Open **Coverage review** for a workspace-wide report. Use the report search to narrow it to a module or feature.

- **Behaviors by layer** groups tests by declared behavior or inferred topic. Select a row to browse the group. The related-tests section suggests a case from each matching layer based on words shared by titles and suites.
- **Possible duplicates** compares titles, modules, parameters and matcher patterns across source locations. Compare the actual setup before consolidating tests.
- **Covered** and **Partial coverage** link each reviewed decision to inspected cases. A partial decision names the part that still needs proof. **Missing coverage** means no direct assertion for the stated behavior was found in this review. **Rules needing review** includes changed or missing implementation files and invalidated evidence.
- **All implemented behaviors** links back to each rule and distinguishes inspected tests from keyword suggestions. The detail view of a cited test links back to the rule. **Export review** downloads the current Markdown report. A [snapshot](../../docs/test-quality-review.md) is included in the repository.

## Test quality and retirement

**Screened** means the automated checks ran. **Reviewed** means a test was inspected against a requirement or a specific contract. **Needs review** flags suspicious assertions, missing notes, helper-only assertions and execution conditions for inspection. A flag alone never deprecates a test.

Keep useful behavior protected before retiring a misleading or superseded scenario. Add `@deprecated` with a specific reason and `@replacement` with the exact title of an active test in the same file. Keep the original scenario notes. These annotations leave the runner unchanged. Deprecated tests remain searchable in the quality selector and report, and are excluded from active counts, related tests, duplicate detection and requirement evidence.

The review decisions live in `reviewed-rules.json`. The explorer compares the rule text, linked production files and cited test bodies with the reviewed versions. A mismatch, missing citation or deprecated case invalidates the decision. Recheck changed fixtures, external helpers, configuration and business decisions separately. Adding a new test does not automatically close a recorded gap. Review its assertions and update the decision. After reviewing changes, run `node scripts/test-explorer/sync.mjs --write` from `ui` with both repositories present. Run it again without `--write` to check the generated files.

The review uses the current UI, backend and database implementation as the source of truth. The index is a curated subset. Planned flows and prose in business documents do not count toward coverage. Add a statement and its owning workspace paths and line numbers to `reviewed-rules.json` after inspecting the code. Use `fingerprint` from `review.mjs` on the statement, each entire source file and each cited test declaration. Record the decision, the reason and any remaining gap. Review the source again when a fingerprint changes, even for an unrelated edit in the same file.

Authentication covers credentials, invitations and sign-in sessions. Look under **Delegated access** for support sessions, **Email** for message templates and **Access & permissions** for permission checks. A business module such as Leads keeps its own authority tests.

## Add a test

Use the existing project conventions. Discovery checks these paths on refresh and every ten seconds while the tab is visible.

- `backend/tests/**/*.test.ts`
- `backend/scripts/**/*.test.mjs` for backend tooling and wizard checks
- `ui/src/**/*.test.{ts,tsx}`
- `ui/scripts/**/*.test.mjs`
- Playwright test and spec files under `ui/tests/e2e`

Give each new test a title that states the observable outcome. Write `@given`, `@when` and `@then` on separate lines immediately above the declaration. You may inherit common context from a suite. The other tags are optional. Use `@behavior` to group a business rule across UI and backend suites with the same module.

```ts
/**
 * @module Authentication
 * @feature Independent portal sessions
 * @behavior Signing out
 * @given The user has signed in to both portals.
 * @when The user signs out of Company.
 * @then Company returns to login and Platform stays signed in.
 * @why Leaving one portal should preserve work in the other.
 */
```

Module names default to path rules in `catalog.mjs`. Use existing names in overrides to keep related tests together. Keep scenario notes in sync with the assertions during review.

For a parameterized test, use `{{field}}` to insert a literal value from an object row or surrounding loop. For example, `@given The {{audience}} portal encounters {{cause}}.` resolves the portal from the outer suite and the cause from the individual case. Unresolved fields remain visible for review.

## Interpret the catalog

Entries represent source declarations and statically expanded cases. Playwright projects do not multiply the count. Conditional checks, fixtures and helper calls can affect what runs. Direct assertions are shown even when conditional. A missing search result does not prove missing coverage, and a listed test does not prove it passed.

The parser handles nested suites, common literal tables, loops and the current backend conformance helpers. Runtime-generated tables may appear as one dynamic entry. New custom wrappers or file patterns may require discovery changes. Files with parse errors or no recognized declarations produce warnings. Mixed files can still contain unrecognized cases.

## Coverage checks in CI

Each repository runs `node scripts/test-coverage.mjs` against its own `docs/test-coverage.json`. It checks hashes for complete referenced source and test files and compares reviewed behavior IDs with the Git base. The UI also checks the decision file. CI can run with one checkout. The combined sync checks evidence in both checkouts and refuses stale or incomplete decisions. A file change can be unrelated to a rule. Inspect it before updating the manifest. Preserve coverage when renaming or replacing a rule and coordinate changes to the two repositories.

Start with the [module guide](../../docs/test-modules.md) for examples. The report counts reviewed examples separately from the rest of the inventory. An unmapped case is a review opportunity. Only the linked behaviors have an explicit coverage decision.

## Documentation checks

Run `node scripts/test-documentation.mjs` in either repository with dependencies installed. Each CI workflow runs its own copy, so no sibling checkout is needed. The local comparison defaults to HEAD. Set `TEST_DOCS_BASE` to a Git commit to review a branch against another revision.

The historical baseline contains file-and-declaration fingerprints. Only unchanged historical declarations qualify for source-derived notes. Add written notes when editing one. For changed written cases, update the scenario or verify that it remains accurate and include the exact `@reviewed` fingerprint printed by the check. Never refresh the baseline to silence a warning. The check compares declaration source, enclosing table expressions and loops. Changes confined to imported fixtures, application code or external data need manual review.

The check counts declarations. The explorer expands rows and helper registrations, so its count is usually higher. Run `bun run test scripts/test-explorer` from `ui` to exercise discovery, documentation checks and reports.
