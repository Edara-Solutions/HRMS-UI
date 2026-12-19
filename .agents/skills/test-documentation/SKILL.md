---
name: test-documentation
description: Document new and changed Edara UI and backend tests, review stale scenario notes, and diagnose the test documentation CI check.
---

# Test documentation

Read the test, its setup, relevant fixtures and assertions. Describe the starting condition, the action and the observable result in language a developer can search. Keep the test title specific. Place the following block immediately above the test declaration.

```ts
/**
 * @given Another active branch has the same name with different capitalization.
 * @when The Company creates the branch.
 * @then The API returns 409 and leaves the existing branch unchanged.
 */
```

Only describe effects the test checks. Explain the business reason with @why when it is useful. Use @module or @feature for ambiguous paths. For parameterized cases use {{field}} for literal object rows or surrounding loop variables. Keep common suite context separate from each case's own expected outcome.

Run `node scripts/test-documentation.mjs` from this repository. For a changed test, verify its explanation against the new assertions. Update stale text or add the suggested @reviewed fingerprint if the existing text still applies. Replace source-derived cases with written notes when changing their behavior. Never expand the historical baseline to pass CI. Open the local explorer from the UI repository with `bun run test:explore` to inspect individual cases.
