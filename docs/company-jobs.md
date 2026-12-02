# Company Jobs — UI decisions

The backend business flow is the source of truth for rules: `docs/Business-flow/company-jobs-business-flow.md` in the backend repository. This page records only what the Company Portal must show and do because of those decisions.

## Model the screens follow

- **Job** is a flat Company-wide catalog (Accountant, Recruiter). It does not belong to a Department. Employee forms show Job and Department as independent pickers; choosing a Department never filters or clears the Job.
- **Level** (Junior, Senior, Lead) is a separate, Company-controlled catalog. It is deferred; until it exists, no Level field is shown from this work.
- **Job Title** is Level + Job, such as "Senior Accountant", composed for display and never stored. Without a Level it shows the Job alone; without a Job it shows the Level alone, or nothing.

## Jobs catalog screen

- Mirrors the Departments catalog: list sorted by name, create, rename, delete. A Job has a name only (up to 120 characters).
- A duplicate name returns 409 and shows on the name field.
- Delete is refused with 409 while a **current** employee holds the Job; show "Reassign current employees before deleting this job". Former (resigned or terminated) employees do not block deletion.
- Rename is a correction and changes the name everywhere, including former employees. When the kind of work changes, the user should create a new Job instead; seniority changes belong to Level.

## Employee forms

- Create, edit, and bulk forms accept an optional Job picker that lists **active Jobs only**, plus **No job**. Clearing sends `jobPublicId: null`; leaving the field untouched omits it.
- Read the embedded reference from user responses, not the catalog list, so deleted Jobs still have a name:

  ```json
  "job": { "publicId": "…", "name": "Fax Operator", "deleted": true }
  ```

- A deleted Job on a former employee shows its name with a grey **Deleted** badge and no warning.

## Rehire (reactivating a former employee)

When the status moves from Resigned or Terminated to a current status and the employee holds a deleted Job (later also a deleted Department or Branch):

1. Show one warning above the fields: "*Name* can't be reactivated with deleted assignments. Choose active replacements, or clear them."
2. Highlight only the fields holding deleted entries; each offers the active picker plus **No job** (or the equivalent clear option).
3. Keep **Save** disabled until every highlighted field has a replacement or is cleared.
4. Save sends one `PATCH` with the status change and the replacements.
5. If the server still rejects (`jobPublicId`: "Select an active job"), show the error on that field.

```text
┌─ Edit employee: Sara Hassan ────────────────────────────────┐
│ Status          [ Active          ▾ ]   (was: Resigned)     │
│                                                             │
│ ⚠ Sara can't be reactivated with deleted assignments.       │
│   Choose active replacements, or clear them.                │
│                                                             │
│ Job             Fax Operator  [Deleted]                     │
│                 [ Select an active job…        ▾ ]          │
│                   ○ Archive Clerk                           │
│                   ○ Office Assistant                        │
│                   ○ No job                                  │
│                                                             │
│ Department      Operations  ✓                               │
│ Branch          Cairo HQ    ✓                               │
│                                                             │
│                         [ Cancel ]  [ Save ] (disabled)     │
└─────────────────────────────────────────────────────────────┘
```

## Setup checklist

- `SET_JOBS` stays optional and shows the active Job count. A Company can skip it.
- For new Companies it no longer waits for Departments or Branches; it still appears after Departments in the suggested order. Companies already onboarding keep their existing steps.

## Delivery and API

- Piece 1 adds Jobs and the `job` reference. Piece 2 adds embedded `department` and `branch` references with the same Deleted badge and rehire handling.
- Changes are additive: `departmentPublicId` and `branchPublicId` remain in responses, so existing screens keep working and can switch to the embedded references when convenient.

## Deferred

Level, Position, Employment Periods (high priority), Organization Assignment History (high priority), pay grade, job description, job code, job family, bilingual catalog names, and versioned Job names.
