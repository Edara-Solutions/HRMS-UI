# Test Explorer module guide

From the UI checkout run `bun run test:explore`. Open a module below, read the scenario and its assertions, then use **Run test**. The example links open the local explorer on port 4399. **Runs** contains local results and failure output.

To investigate an existing behavior, start with a reviewed example. Choose its module and remove any search filters to browse neighboring cases. Compare layers before adding a test. The module totals include historical and deprecated cases. The listed behaviors reflect inspected evidence only.

See the [runner and review guide](../scripts/test-explorer/README.md) and the [full evidence report](test-quality-review.md).

## Access & permissions

Backend · Integration (93) · Backend · Unit (121) · UI · E2E (13) · UI · Unit (77)

- Missing or expired assignments cannot authorize an operation. Expiration is checked before the Owner bypass. [Inspect the test](http://127.0.0.1:4399/#1b70b172f62e91d1e3c3)
- Ordinary roles require an exact case-sensitive permission action. [Inspect the test](http://127.0.0.1:4399/#6e8aa187e07b6c2fcf8f)
- The UI uses explicit grants and never infers a permission from an Owner or Platform label. [Inspect the test](http://127.0.0.1:4399/#2ee22aed194097f3ce34)
- A frozen Company is denied even when writing the refusal audit event fails. [Inspect the test](http://127.0.0.1:4399/#2af7deab9dca079eaf09)
- Target restrictions disable a permitted action with a specific reason. Without the underlying permission the action stays hidden. [Inspect the test](http://127.0.0.1:4399/#07368542fbb87f86a551)

274 cases have automated screening only. 31 files with screened cases have no linked behavior in this module.

<details><summary>Files to review</summary>

- [backend/tests/integration/company-identity/company-role-administration.api.test.ts](http://127.0.0.1:4399/#4cbce08d08f810a77ca2)
- [backend/tests/integration/notifications/role-assigned-notification.test.ts](http://127.0.0.1:4399/#ea6ed89e65a93c0a5d71)
- [backend/tests/integration/platform-companies/company-access-policy.api.test.ts](http://127.0.0.1:4399/#684df8c76edf534a03e5)
- [backend/tests/integration/platform-identity/platform-authority-protocol.test.ts](http://127.0.0.1:4399/#83f13aba0434d6ed545f)
- [backend/tests/integration/platform-identity/platform-authority-reconciliation.test.ts](http://127.0.0.1:4399/#e32d9dbcf78764eb1e17)
- [backend/tests/integration/platform-identity/platform-role-administration.api.test.ts](http://127.0.0.1:4399/#94465feafa6ef2db72ce)
- [backend/tests/unit/company-access-policies/change-company-access-policy.test.ts](http://127.0.0.1:4399/#24a4986678a08b1eb746)
- [backend/tests/unit/identity-erasure/authorize-company-identity-erasure.test.ts](http://127.0.0.1:4399/#f33793b1922d053ddaaa)
- [backend/tests/unit/platform-rbac/platform-authorization-conformance.test.ts](http://127.0.0.1:4399/#959ec98ef5895438913f)
- [backend/tests/unit/rbac/assign-permissions-to-role.test.ts](http://127.0.0.1:4399/#972cfd514efa5db1a7e9)
- [backend/tests/unit/rbac/assign-role-to-user.test.ts](http://127.0.0.1:4399/#d81ff957647ef2fb0fd1)
- [backend/tests/unit/rbac/create-role.test.ts](http://127.0.0.1:4399/#9ec7e25748cbd600cdac)
- [backend/tests/unit/rbac/delete-role.test.ts](http://127.0.0.1:4399/#cb99fa83d296cd62af66)
- [backend/tests/unit/rbac/get-permissions.test.ts](http://127.0.0.1:4399/#e9ce130aea2b43065ad7)
- [backend/tests/unit/rbac/get-role.test.ts](http://127.0.0.1:4399/#1e980e5c12a350b44660)
- [backend/tests/unit/rbac/get-roles.test.ts](http://127.0.0.1:4399/#09b660573cfe11a8f83a)
- [backend/tests/unit/rbac/get-user-role.test.ts](http://127.0.0.1:4399/#d92ed314f8d50da9bddb)
- [backend/tests/unit/rbac/permission-names.test.ts](http://127.0.0.1:4399/#8fd4887f04c502fd8d37)
- [backend/tests/unit/rbac/revoke-role-from-user.test.ts](http://127.0.0.1:4399/#4694ab68ee07223c87f1)
- [backend/tests/unit/rbac/seed-permissions.test.ts](http://127.0.0.1:4399/#16903c3ab5f951d9622d)
- [backend/tests/unit/rbac/transfer-ownership.test.ts](http://127.0.0.1:4399/#adc2a30740d3d86d4a9e)
- [backend/tests/unit/rbac/update-role.test.ts](http://127.0.0.1:4399/#e164c4a03981a14b5584)
- [backend/tests/unit/test-infra/authorization-conformance.test.ts](http://127.0.0.1:4399/#ecae001f7941ae729616)
- [ui/src/pages/company/role/model/role.test.ts](http://127.0.0.1:4399/#0e18b27cb14f568a49c9)
- [ui/src/pages/company/role/ui/role-page.test.tsx](http://127.0.0.1:4399/#c449163ad0bc497a8bd1)
- [ui/src/pages/platform/access-requests/ui/access-requests-page.test.tsx](http://127.0.0.1:4399/#5122defca5992a54525e)
- [ui/src/pages/platform/roles/model/grants.test.ts](http://127.0.0.1:4399/#cc74c1a932e7f62e502f)
- [ui/src/pages/platform/roles/ui/role-page.test.tsx](http://127.0.0.1:4399/#bfe142c0819b831d7f72)
- [ui/src/shared/api/access/platform-access.test.ts](http://127.0.0.1:4399/#52cca9cf0855fe563af1)
- [ui/src/shared/api/transport/delegated-operation.test.ts](http://127.0.0.1:4399/#66161e72dfc427080948)
- [ui/tests/e2e/platform-governance.spec.ts](http://127.0.0.1:4399/#f3f33657f9a84938cc29)

</details>

## Announcements

Backend · Integration (21) · Backend · Unit (42) · UI · Unit (16)

- Announcement dispatch defaults to ten attempts and a deadline 24 hours after the due time. Invalid retry budgets are refused. [Inspect the test](http://127.0.0.1:4399/#f795121b70a7dd94a318)
- Announcement retries stop on a permanent failure, an exhausted attempt budget or a next attempt at or beyond the deadline. [Inspect the test](http://127.0.0.1:4399/#3b99ed01b5eea82726de)
- Announcement composition defaults to a Company blast and deduplicates Company targets and equivalent role rules. [Inspect the test](http://127.0.0.1:4399/#61c4612887dfb780f9a2)

64 cases have automated screening only. 6 files with screened cases have no linked behavior in this module.

<details><summary>Files to review</summary>

- [backend/tests/integration/announcements/announcement-delivery.test.ts](http://127.0.0.1:4399/#c1ecffcf639ce8a412fe)
- [backend/tests/integration/announcements/announcements-api.test.ts](http://127.0.0.1:4399/#44975f938878b6f877f0)
- [backend/tests/unit/announcements/announcement-config.test.ts](http://127.0.0.1:4399/#53b3cec96599560810ec)
- [backend/tests/unit/announcements/announcement-outcome.test.ts](http://127.0.0.1:4399/#1b7db75081eb8c98b918)
- [ui/src/pages/platform/announcements/api/announcements.test.ts](http://127.0.0.1:4399/#3c9a26bd0bdd4b6c8942)
- [ui/src/pages/platform/announcements/ui/platform-announcements-page.test.tsx](http://127.0.0.1:4399/#18698bef9b596d2d7e9b)

</details>

## Audit events

Backend · Integration (133) · Backend · Unit (95) · UI · Unit (106)

- Saving a complete profile normalizes legal identifiers, synchronizes the name and records material changes in the audit trail. [Inspect the test](http://127.0.0.1:4399/#1c390d7b6e65dda1c268)
- Audit actor search requires at least two trimmed characters and limits suggestions to ten. [Inspect the test](http://127.0.0.1:4399/#3d275ca8976cde9a6f8c)

331 cases have automated screening only. 53 files with screened cases have no linked behavior in this module.

<details><summary>Files to review</summary>

- [backend/tests/integration/audit-events/audit-actor-search.api.test.ts](http://127.0.0.1:4399/#6aa77ca37839a658ef87)
- [backend/tests/integration/audit-events/audit-eraser-projection-and-concurrency.test.ts](http://127.0.0.1:4399/#4bf4cc3293840044c00c)
- [backend/tests/integration/audit-events/audit-eraser.test.ts](http://127.0.0.1:4399/#616139e413a29ecd2b31)
- [backend/tests/integration/audit-events/audit-event-database-roles.test.ts](http://127.0.0.1:4399/#e16b872d9f56537efa75)
- [backend/tests/integration/audit-events/audit-reader-capability.test.ts](http://127.0.0.1:4399/#fdede61da2f35098830c)
- [backend/tests/integration/audit-events/audit-recorder-tenancy.test.ts](http://127.0.0.1:4399/#e26dc15559be943d8999)
- [backend/tests/integration/audit-events/audit-trail-filters.test.ts](http://127.0.0.1:4399/#0798abe0c24c51d57485)
- [backend/tests/integration/audit-events/audit-trail-indexes.test.ts](http://127.0.0.1:4399/#edd73b07068d139d9bb4)
- [backend/tests/integration/audit-events/audit-trail-readers.test.ts](http://127.0.0.1:4399/#7d9ae51489663152104b)
- [backend/tests/integration/audit-events/audit-trail.api.test.ts](http://127.0.0.1:4399/#28f664e6b0c3acfe5def)
- [backend/tests/integration/audit-events/delegated-observation-evidence.test.ts](http://127.0.0.1:4399/#8fe352ead37172eea2f0)
- [backend/tests/integration/audit-events/transaction-runner.seam.test.ts](http://127.0.0.1:4399/#6ca2dc8c0b0cf08f2105)
- [backend/tests/integration/companies/company-lifecycle-audit-atomicity.test.ts](http://127.0.0.1:4399/#ec1e0f570d153ef28cc1)
- [backend/tests/integration/company-access-policies/company-access-policy-audit-atomicity.test.ts](http://127.0.0.1:4399/#d6e4449d7ab8662d653b)
- [backend/tests/integration/company-activation/company-activation-audit-atomicity.test.ts](http://127.0.0.1:4399/#60c1330b7d5f1c8aef86)
- [backend/tests/integration/company-setup/company-setup-audit-atomicity.test.ts](http://127.0.0.1:4399/#32a2f702320cc0e7346c)
- [backend/tests/integration/company-subscriptions/company-subscription-audit-atomicity.test.ts](http://127.0.0.1:4399/#896f5447cc24f374907b)
- [backend/tests/integration/leads/lead-audit-atomicity.test.ts](http://127.0.0.1:4399/#ce5ec662c5248a92995c)
- [backend/tests/integration/users/user-audit-atomicity.test.ts](http://127.0.0.1:4399/#ebc9c8aef8fb5ecb92b0)
- [backend/tests/integration/users/user-audit-erasure.test.ts](http://127.0.0.1:4399/#1602b188aed76addb590)
- [backend/tests/unit/audit-events/actor-exposure.test.ts](http://127.0.0.1:4399/#2d23440afc391f3fe186)
- [backend/tests/unit/audit-events/audit-eraser.test.ts](http://127.0.0.1:4399/#1a53d5fd907033ea79cb)
- [backend/tests/unit/audit-events/audit-event-actor-enforcement.test.ts](http://127.0.0.1:4399/#f6da70bddb59b2380333)
- [backend/tests/unit/audit-events/audit-event-config.test.ts](http://127.0.0.1:4399/#93171caf836d728b69c8)
- [backend/tests/unit/audit-events/audit-event-startup-readiness.test.ts](http://127.0.0.1:4399/#82f5734e5ba19ed2b8c2)
- [backend/tests/unit/audit-events/audit-event.catalog.test.ts](http://127.0.0.1:4399/#19479f32a995ecf43949)
- [backend/tests/unit/audit-events/audit-trail-cursor.test.ts](http://127.0.0.1:4399/#b332c7adc4a24456fee1)
- [backend/tests/unit/audit-events/audit-trail-name-resolution.test.ts](http://127.0.0.1:4399/#231039f7a75e3a4a061b)
- [backend/tests/unit/audit-events/audit-trail-query-schema.test.ts](http://127.0.0.1:4399/#bcc5d0a54877edfca206)
- [backend/tests/unit/audit-events/audit-trail-wire-names.test.ts](http://127.0.0.1:4399/#bb7cc68a71f328bfb301)
- [backend/tests/unit/audit-events/audit-trail-wire-schema.test.ts](http://127.0.0.1:4399/#6a340f7ae0a01bec8325)
- [backend/tests/unit/audit-events/generate-catalog-reference.test.ts](http://127.0.0.1:4399/#236e14274df452d32b74)
- [backend/tests/unit/audit-events/observed-audit-event.test.ts](http://127.0.0.1:4399/#347c58dec6906a9c2c28)
- [backend/tests/unit/audit-events/standalone-audit-fault-reporter.test.ts](http://127.0.0.1:4399/#d62b2cfb759d6d4178fc)
- [backend/tests/unit/audit-events/standalone-recorder.test.ts](http://127.0.0.1:4399/#457c99c2206d2615dcef)
- [backend/tests/unit/audit-events/transactional-recorder.test.ts](http://127.0.0.1:4399/#d21f9d30ec045c75697e)
- [backend/tests/unit/company-profiles/company-profile-audit-catalog.test.ts](http://127.0.0.1:4399/#67e7583c9dbd5d979050)
- [backend/tests/unit/company-profiles/update-company-profile-audit.test.ts](http://127.0.0.1:4399/#9aae847f152a0ed3f5a0)
- [ui/scripts/check-audit-labels.test.mjs](http://127.0.0.1:4399/#c7a08150ad0e1d92162b)
- [ui/scripts/generate-audit-catalog.test.mjs](http://127.0.0.1:4399/#2a68c5ec140406af97ad)
- [ui/src/features/audit-filters/model/audit-date-range.test.ts](http://127.0.0.1:4399/#2687e1d6c50d7c24187e)
- [ui/src/features/audit-filters/model/audit-event-taxonomy.test.ts](http://127.0.0.1:4399/#0b767f441d563220a7af)
- [ui/src/features/audit-filters/model/audit-filters.test.ts](http://127.0.0.1:4399/#808b48ec7ba9314e1728)
- [ui/src/pages/company/audit/ui/company-audit-page.test.tsx](http://127.0.0.1:4399/#c0aceddbd61bc5a02336)
- [ui/src/pages/platform/audit/api/audit.test.ts](http://127.0.0.1:4399/#13b299308eb28a44b163)
- [ui/src/pages/platform/audit/ui/platform-audit-catalog-page.test.tsx](http://127.0.0.1:4399/#16ee5e83f91b4f38c32d)
- [ui/src/pages/platform/audit/ui/platform-audit-event-insight.test.tsx](http://127.0.0.1:4399/#aa028f2cf0345f51fba9)
- [ui/src/pages/platform/audit/ui/platform-audit-page.test.tsx](http://127.0.0.1:4399/#6ceb67211868c74765fb)
- [ui/src/widgets/audit-detail/model/audit-identity.test.ts](http://127.0.0.1:4399/#64015776ada226a88020)
- [ui/src/widgets/audit-detail/model/audit-labels.test.ts](http://127.0.0.1:4399/#c7d237e34b3f9afc6e50)
- [ui/src/widgets/audit-detail/model/use-audit-row-expansion.test.ts](http://127.0.0.1:4399/#7054c750e3d411cb7f92)
- [ui/src/widgets/audit-detail/ui/audit-detail.test.tsx](http://127.0.0.1:4399/#f6f07f1e012f4b69604d)
- [ui/src/widgets/audit-detail/ui/audit-event-row.test.tsx](http://127.0.0.1:4399/#8e62ba371f35c526a5cb)

</details>

## Authentication

Backend · Integration (154) · Backend · Unit (36) · UI · E2E (8) · UI · Unit (103)

- Passwords require 8 to 128 characters, mixed case, a digit and a special character. [Inspect the test](http://127.0.0.1:4399/#d2aaf254a90b9eb95129)
- Platform access tokens and invitations must expire sooner than their Company equivalents. [Inspect the test](http://127.0.0.1:4399/#8022b3d0bd5e84370254)
- A session authenticates only its own audience. Company password completion leaves Platform access independent. [Inspect the test](http://127.0.0.1:4399/#a38c137f1d1ee21fe469)
- Return destinations stay within the signed-in audience and drop credential-bearing search and fragment data. [Inspect the test](http://127.0.0.1:4399/#36183463eb77efd3f8d7)

271 cases have automated screening only. 26 files with screened cases have no linked behavior in this module.

<details><summary>Files to review</summary>

- [backend/tests/integration/auth/force-reset-recovery.api.test.ts](http://127.0.0.1:4399/#497ddcc925b32ed38224)
- [backend/tests/integration/auth/password-change-gate.api.test.ts](http://127.0.0.1:4399/#ab8a85c7ed6d8ddd9718)
- [backend/tests/integration/auth/reissue-invitation-recovery.api.test.ts](http://127.0.0.1:4399/#bbcfba0fbf0c8aad8aff)
- [backend/tests/integration/company-identity/company-auth-audit.api.test.ts](http://127.0.0.1:4399/#7387b828bcda1f04639d)
- [backend/tests/integration/company-identity/company-auth.api.test.ts](http://127.0.0.1:4399/#d92cbc7cbbfa0e94f2be)
- [backend/tests/integration/infra/session-store-conformance.test.ts](http://127.0.0.1:4399/#d07d4147064e94128fcd)
- [backend/tests/integration/platform-identity/platform-auth-audit.api.test.ts](http://127.0.0.1:4399/#6b0ae494441b09ae6246)
- [backend/tests/integration/platform-identity/platform-auth.api.test.ts](http://127.0.0.1:4399/#fabc8d43f30b618a3b6c)
- [backend/tests/integration/platform-identity/platform-credential-atomicity.test.ts](http://127.0.0.1:4399/#7061b99df4de93660555)
- [backend/tests/integration/platform-identity/platform-credential-recovery.api.test.ts](http://127.0.0.1:4399/#fe4ae27c733ad36e719a)
- [backend/tests/integration/platform-identity/platform-invitation.api.test.ts](http://127.0.0.1:4399/#f390b2a90dee551a0cc0)
- [backend/tests/integration/platform-identity/platform-login-throttle.test.ts](http://127.0.0.1:4399/#25f6b7be37773e3096bc)
- [backend/tests/integration/users/employee-invitation.api.test.ts](http://127.0.0.1:4399/#304a309cee9920a3e1af)
- [backend/tests/unit/auth/force-password-reset.test.ts](http://127.0.0.1:4399/#3c4b419855774732248d)
- [backend/tests/unit/auth/list-user-sessions.test.ts](http://127.0.0.1:4399/#9d26d3646880b7cbc704)
- [backend/tests/unit/auth/reissue-invitation.test.ts](http://127.0.0.1:4399/#d16e7174cb22523e4b4b)
- [backend/tests/unit/auth/revoke-user-session.test.ts](http://127.0.0.1:4399/#5a81f7964c8a3e644e52)
- [backend/tests/unit/company-auth/company-auth.domain.test.ts](http://127.0.0.1:4399/#521508f16cfd6c4706dc)
- [ui/src/features/auth/ui/forced-password-change-modal.test.tsx](http://127.0.0.1:4399/#0f0b3cf58caa793ca8c8)
- [ui/src/pages/audience-auth/ui/audience-auth-page.test.tsx](http://127.0.0.1:4399/#4ba4e37de1f9783ec05a)
- [ui/src/shared/auth/audience-session.test.ts](http://127.0.0.1:4399/#4f3450d5683621538145)
- [ui/src/shared/auth/company-session.test.ts](http://127.0.0.1:4399/#38424605a11e5d4fbd93)
- [ui/src/shared/auth/credential-context.test.ts](http://127.0.0.1:4399/#79bf9cbc2237968b899c)
- [ui/src/shared/company-auth/company-auth.test.ts](http://127.0.0.1:4399/#8163ed6357fee3179bfe)
- [ui/src/widgets/credential-frame/ui/credential-frame.test.tsx](http://127.0.0.1:4399/#8e2eb6d3b2cdf10728e1)
- [ui/tests/e2e/audience-auth.spec.ts](http://127.0.0.1:4399/#97665b205c213e8b26e9)

</details>

## Companies

Backend · Integration (57) · Backend · Unit (71) · UI · E2E (11) · UI · Unit (49)

- The jobs step in the setup presets depends only on completing the Company profile step. [Inspect the test](http://127.0.0.1:4399/#c06537b708f485634e86)
- The jobs step can be completed explicitly without counting jobs, or skipped through setup transitions. [Inspect the test](http://127.0.0.1:4399/#23bd83b68a204a294dac)
- Completion requires an in-progress step and is idempotent. The profile step also requires a complete Company profile. [Inspect the test](http://127.0.0.1:4399/#23bd83b68a204a294dac)
- Pending and in-progress setup steps can be skipped. A repeated skip has no effect and a completed step cannot be skipped. [Inspect the test](http://127.0.0.1:4399/#e6bf277aea7f4f0913ea)
- Only completed or skipped required setup steps satisfy the setup check for activation. [Inspect the test](http://127.0.0.1:4399/#942f60865ab82050b6a4)
- Freezing a Company records the transition once. A repeat freeze returns ALREADY_EXISTS without another event. [Inspect the test](http://127.0.0.1:4399/#d4b30d3f86499dda4d41)

177 cases have automated screening only. 20 files with screened cases have no linked behavior in this module.

<details><summary>Files to review</summary>

- [backend/tests/integration/companies/company-registry-view.api.test.ts](http://127.0.0.1:4399/#b4d79834f023770d3f4a)
- [backend/tests/integration/companies/seed-lifecycle.test.ts](http://127.0.0.1:4399/#d63150ecdfa3eb705375)
- [backend/tests/integration/company-configs/company-configs.api.test.ts](http://127.0.0.1:4399/#b22da188c94855ada56d)
- [backend/tests/integration/platform-companies/platform-company-registry.api.test.ts](http://127.0.0.1:4399/#235dd1aca2f9141b540a)
- [backend/tests/unit/companies/create-company.test.ts](http://127.0.0.1:4399/#aba3b96556f70f4bc9c4)
- [backend/tests/unit/companies/delete-company.test.ts](http://127.0.0.1:4399/#25554ce44d2e97316ac9)
- [backend/tests/unit/companies/get-companies-cursor.test.ts](http://127.0.0.1:4399/#4edc9d5147675593ba99)
- [backend/tests/unit/companies/get-companies-page.test.ts](http://127.0.0.1:4399/#136011f5ccebe40d3681)
- [backend/tests/unit/companies/get-company.test.ts](http://127.0.0.1:4399/#75c61e687584d92ebaae)
- [backend/tests/unit/companies/restore-company.test.ts](http://127.0.0.1:4399/#75c5ccaf43448d565ced)
- [backend/tests/unit/companies/update-company.test.ts](http://127.0.0.1:4399/#0f2505980c9cc3eaec7d)
- [backend/tests/unit/company-activation/activation-projection.test.ts](http://127.0.0.1:4399/#f1b99827db8632cc0610)
- [backend/tests/unit/company-setup/company-setup-service.test.ts](http://127.0.0.1:4399/#2a7af9d3c0d4c0d9e234)
- [backend/tests/unit/migrations/company-setup-lifecycle-cleanup.test.ts](http://127.0.0.1:4399/#4a3d23639c5f5ee9ef17)
- [ui/src/pages/company/setup/ui/company-setup-page.test.tsx](http://127.0.0.1:4399/#a4510a25a30b8bc68bea)
- [ui/src/pages/platform/companies/ui/platform-companies-page.test.tsx](http://127.0.0.1:4399/#b663024c81792741bdc9)
- [ui/src/pages/platform/company-detail/api/company-detail.test.ts](http://127.0.0.1:4399/#f96615be2149198b0916)
- [ui/src/pages/platform/company-detail/ui/platform-company-detail-page.test.tsx](http://127.0.0.1:4399/#b32dd8b96bc1a6774310)
- [ui/src/pages/platform/company-detail/ui/transition-form.test.tsx](http://127.0.0.1:4399/#298c5c75ba0129500d72)
- [ui/tests/e2e/platform-companies.spec.ts](http://127.0.0.1:4399/#b77c72bd31d4f4426008)

</details>

## Delegated access

Backend · Integration (64) · Backend · Unit (14) · UI · E2E (18) · UI · Unit (33)

- A pending delegated-access request lapses at 24 hours. A used approval remains distinguishable from an expired unused approval. [Inspect the test](http://127.0.0.1:4399/#67c2ccf7186237062fba)
- Delegated approval can narrow scope or duration only within the offered lengths. [Inspect the test](http://127.0.0.1:4399/#15cd34e2a51436a673fb)
- A delegated session expires at the approved instant. Explicit closure takes precedence over expiry. [Inspect the test](http://127.0.0.1:4399/#8220840db29b798aa624)

120 cases have automated screening only. 8 files with screened cases have no linked behavior in this module.

<details><summary>Files to review</summary>

- [backend/tests/integration/platform-access-sessions/access-sessions.api.test.ts](http://127.0.0.1:4399/#e5afe8bd5ae5efc22b79)
- [backend/tests/integration/platform-access-sessions/company-email-diagnostics.api.test.ts](http://127.0.0.1:4399/#601fd74389676ce7d6fe)
- [backend/tests/integration/platform-access-sessions/delegated-company-portal.api.test.ts](http://127.0.0.1:4399/#23bdd40fd00d52dc770f)
- [ui/src/pages/platform/access-session/model/email-diagnostics.test.ts](http://127.0.0.1:4399/#c3fb9b3368684c5b6b1e)
- [ui/src/pages/platform/access-session/model/session.test.ts](http://127.0.0.1:4399/#91e98635ff5724eb0eb2)
- [ui/src/pages/platform/access-session/ui/access-session-page.test.tsx](http://127.0.0.1:4399/#0b146189a33150d6e0a8)
- [ui/src/pages/platform/access-session/ui/email-diagnostics-panel.test.tsx](http://127.0.0.1:4399/#98ff99785a114e1d4902)
- [ui/tests/e2e/platform-access-sessions.spec.ts](http://127.0.0.1:4399/#1598076149f32dc5738c)

</details>

## Email

Backend · Integration (189) · Backend · Unit (325) · UI · E2E (10) · UI · Unit (69)

- Company email sending is blocked by deletion, freeze or suspension in that priority order. [Inspect the test](http://127.0.0.1:4399/#eeb1e0484aa008d71b96)
- Company email readiness reports the first failure in domain, brand, then template order. [Inspect the test](http://127.0.0.1:4399/#22c56106034f39b664cd)
- The Company email catalog lists only Company types and hides Platform invitation templates. [Inspect the test](http://127.0.0.1:4399/#44bb0c91f6201a944fd8)

582 cases have automated screening only. 77 files with screened cases have no linked behavior in this module.

<details><summary>Files to review</summary>

- [backend/tests/integration/companies/onboard-existing-company-email-readiness.api.test.ts](http://127.0.0.1:4399/#048665264cb921be543c)
- [backend/tests/integration/emails/cancel-delivery.api.test.ts](http://127.0.0.1:4399/#611f708c9d8bbdbd6956)
- [backend/tests/integration/emails/company-email-readiness.api.test.ts](http://127.0.0.1:4399/#a25ee9241723dfb64eb6)
- [backend/tests/integration/emails/company-email-storage.test.ts](http://127.0.0.1:4399/#0ac9f075e80f0d81d3b4)
- [backend/tests/integration/emails/company-email.api.test.ts](http://127.0.0.1:4399/#c1d3078a5bdbea0a23a3)
- [backend/tests/integration/emails/delivery-attempts.repository.test.ts](http://127.0.0.1:4399/#06bfde6c758bd7de5903)
- [backend/tests/integration/emails/email-audit-atomicity.test.ts](http://127.0.0.1:4399/#715c0a83803136a7bc5c)
- [backend/tests/integration/emails/email-outbox.worker.test.ts](http://127.0.0.1:4399/#fa7ec9c7fa499361c75a)
- [backend/tests/integration/emails/email-preview.api.test.ts](http://127.0.0.1:4399/#04403b36c97b53d6c09e)
- [backend/tests/integration/emails/emails.api.test.ts](http://127.0.0.1:4399/#964ec8601a0cd38f16ca)
- [backend/tests/integration/emails/list-deliveries.api.test.ts](http://127.0.0.1:4399/#4a1f006a1523e1e852e4)
- [backend/tests/integration/emails/outbox-pending-by-revision.repository.test.ts](http://127.0.0.1:4399/#8e3d39a2074e969e3c93)
- [backend/tests/integration/emails/outbox-recovery.worker.test.ts](http://127.0.0.1:4399/#3d84c84e271d897fcfcb)
- [backend/tests/integration/emails/platform-email-operations.api.test.ts](http://127.0.0.1:4399/#9450b81329f0a63eed41)
- [backend/tests/integration/emails/retry-delivery.api.test.ts](http://127.0.0.1:4399/#17d0dd459e8d291d0c4e)
- [backend/tests/integration/emails/sending-controls.api.test.ts](http://127.0.0.1:4399/#af4216d3de74441612fb)
- [backend/tests/integration/emails/sending-pause.worker.test.ts](http://127.0.0.1:4399/#22a48ea5fded18a65f39)
- [backend/tests/integration/emails/template-assignments.api.test.ts](http://127.0.0.1:4399/#50064f254252b3a8685d)
- [backend/tests/integration/emails/template-assignments.repository.test.ts](http://127.0.0.1:4399/#c284276bac48ad09d9b4)
- [backend/tests/integration/emails/test-send.api.test.ts](http://127.0.0.1:4399/#88dd1fd4a647b2930765)
- [backend/tests/integration/emails/worker-observation-context.api.test.ts](http://127.0.0.1:4399/#c43f24700c1b8b2f432a)
- [backend/tests/integration/sending-domains/company-sending-domains.api.test.ts](http://127.0.0.1:4399/#83d86b073586df3f9159)
- [backend/tests/integration/sending-domains/sending-domains.api.test.ts](http://127.0.0.1:4399/#92ebd35120fca7f6e741)
- [backend/tests/unit/emails/aes-gcm-payload-cipher.test.ts](http://127.0.0.1:4399/#5b2764264d2ba48c37ef)
- [backend/tests/unit/emails/company-brand-profile.test.ts](http://127.0.0.1:4399/#eb162786d35b31d99485)
- [backend/tests/unit/emails/company-email-settings.test.ts](http://127.0.0.1:4399/#45ce362501248d2e9b54)
- [backend/tests/unit/emails/company-employee-invitation-custom.render.test.ts](http://127.0.0.1:4399/#84b50e06fc3c5c017d4e)
- [backend/tests/unit/emails/company-employee-invitation.render.test.ts](http://127.0.0.1:4399/#debcd74d10f4d096896c)
- [backend/tests/unit/emails/company-sender-resolver.test.ts](http://127.0.0.1:4399/#847854a1bba2fbdb96b9)
- [backend/tests/unit/emails/company-user-password-reset.render.test.ts](http://127.0.0.1:4399/#8ca5d79efc47b4172d90)
- [backend/tests/unit/emails/company-user-recovery.render.test.ts](http://127.0.0.1:4399/#8f6a71fa2652c4024270)
- [backend/tests/unit/emails/credential-link-routes.test.ts](http://127.0.0.1:4399/#a07a138ecb9236efb2f9)
- [backend/tests/unit/emails/default-company-brand-profile.test.ts](http://127.0.0.1:4399/#a977c5a652e842d18b1f)
- [backend/tests/unit/emails/deliverability-checks.test.ts](http://127.0.0.1:4399/#cb50ecfdb1d824e1cd41)
- [backend/tests/unit/emails/delivery-access.test.ts](http://127.0.0.1:4399/#19bd56ae595f06fc5f55)
- [backend/tests/unit/emails/delivery-failure.test.ts](http://127.0.0.1:4399/#e7eeceaf9e0f25190087)
- [backend/tests/unit/emails/delivery-timeline.test.ts](http://127.0.0.1:4399/#15880324028518f20e11)
- [backend/tests/unit/emails/edara-owner-invitation.render.test.ts](http://127.0.0.1:4399/#7765ab2aa07faf7a7d6f)
- [backend/tests/unit/emails/email-config.test.ts](http://127.0.0.1:4399/#8d9ae95d8c92214f5280)
- [backend/tests/unit/emails/email-dispatch.test.ts](http://127.0.0.1:4399/#f6c6a5f57003982f6089)
- [backend/tests/unit/emails/email-preview-service.test.ts](http://127.0.0.1:4399/#bdf86c9450141d76a2ed)
- [backend/tests/unit/emails/email-sender-resolver.test.ts](http://127.0.0.1:4399/#f9a75faa45c1fbf5c45e)
- [backend/tests/unit/emails/email-template.registry.test.ts](http://127.0.0.1:4399/#8f401a023241ef3c962d)
- [backend/tests/unit/emails/email-type.registry.test.ts](http://127.0.0.1:4399/#f69d148e5dbcd22649a5)
- [backend/tests/unit/emails/email-worker-runtime.test.ts](http://127.0.0.1:4399/#1ef422120736321d02bb)
- [backend/tests/unit/emails/email-worker-signals.test.ts](http://127.0.0.1:4399/#7ab32ab83b01e4955511)
- [backend/tests/unit/emails/email-worker.test.ts](http://127.0.0.1:4399/#bfcdf61f89788087b0b9)
- [backend/tests/unit/emails/format-expiry.test.ts](http://127.0.0.1:4399/#23c945ac24269c45b558)
- [backend/tests/unit/emails/idempotency.test.ts](http://127.0.0.1:4399/#2354a450ec960f6ab1d2)
- [backend/tests/unit/emails/locale-resolution.test.ts](http://127.0.0.1:4399/#4054a732e19bfbaaf040)
- [backend/tests/unit/emails/platform-admin-invitation.render.test.ts](http://127.0.0.1:4399/#94cb87406f1ae83576fa)
- [backend/tests/unit/emails/platform-admin-password-reset.render.test.ts](http://127.0.0.1:4399/#c7721bd605f8dad7f714)
- [backend/tests/unit/emails/platform-recovery-catalog.test.ts](http://127.0.0.1:4399/#389a3304fad89bd9e48f)
- [backend/tests/unit/emails/redaction.test.ts](http://127.0.0.1:4399/#60cd1edb0ad672eacb76)
- [backend/tests/unit/emails/retry-policy.test.ts](http://127.0.0.1:4399/#6beb85e2dca2d7af38b7)
- [backend/tests/unit/emails/sending-controls.test.ts](http://127.0.0.1:4399/#80281c6c5f30b5aa72cd)
- [backend/tests/unit/emails/smtp-startup-check.test.ts](http://127.0.0.1:4399/#9b1c6bff3e41d6ca9a65)
- [backend/tests/unit/emails/template-assignment.test.ts](http://127.0.0.1:4399/#4ff817c95290aa4a936c)
- [backend/tests/unit/emails/timezone-resolution.test.ts](http://127.0.0.1:4399/#d1136f58e6df7e582476)
- [backend/tests/unit/sending-domains/dns-provider.test.ts](http://127.0.0.1:4399/#02a03ebb12028da434db)
- [backend/tests/unit/sending-domains/readiness.domain.test.ts](http://127.0.0.1:4399/#afe5c658e15f69f204e3)
- [backend/tests/unit/sending-domains/sending-domain-service.test.ts](http://127.0.0.1:4399/#4b722bca6787af5680ea)
- [backend/tests/unit/sending-domains/sending-domain.domain.test.ts](http://127.0.0.1:4399/#34c02179a9109c5afb2f)
- [ui/src/pages/company/email-settings/model/email-settings.test.ts](http://127.0.0.1:4399/#62c34023dd3513585763)
- [ui/src/pages/company/email-settings/ui/company-email-settings-page.test.tsx](http://127.0.0.1:4399/#d2b390c5072cc980020c)
- [ui/src/pages/company/email-templates/api/email-templates.test.ts](http://127.0.0.1:4399/#cf3d1902a38d43576f29)
- [ui/src/pages/company/email-templates/model/email-templates.test.ts](http://127.0.0.1:4399/#67a878a3ae960c4f808a)
- [ui/src/pages/company/email-templates/ui/email-templates-page.test.tsx](http://127.0.0.1:4399/#463cf6bdf1da57eadc33)
- [ui/src/pages/platform/email-deliveries/ui/platform-email-deliveries-page.test.tsx](http://127.0.0.1:4399/#0cfa4b3e7eb5142560e9)
- [ui/src/pages/platform/email-sending/ui/platform-email-sending-page.test.tsx](http://127.0.0.1:4399/#3f29c5b00002aa43f88f)
- [ui/src/pages/platform/emails/api/emails.test.ts](http://127.0.0.1:4399/#2ae39ffecfadb2d0969a)
- [ui/src/pages/platform/emails/ui/platform-emails-page.test.tsx](http://127.0.0.1:4399/#4910b3c8031365b8fc24)
- [ui/src/pages/platform/emails/ui/template-preview.test.tsx](http://127.0.0.1:4399/#af47eeb162aece0763a1)
- [ui/src/pages/platform/emails/ui/test-send-form.test.tsx](http://127.0.0.1:4399/#63a8ca92f1c26bb631d6)
- [ui/src/pages/platform/emails/ui/variant-migration.test.tsx](http://127.0.0.1:4399/#58bc71b973651426f820)
- [ui/src/shared/lib/isolate-email-html.test.ts](http://127.0.0.1:4399/#4f839f01f63773df8ff6)
- [ui/tests/e2e/platform-emails.spec.ts](http://127.0.0.1:4399/#1bd67ec6b3cd772f9642)

</details>

## Infrastructure

Backend · Integration (51) · Backend · Runner (34) · Backend · Unit (156) · UI · Unit (101)

- HTTP diagnostics map success, rejection and system fault to INFO, WARN and ERROR and round elapsed milliseconds to two decimals. [Inspect the test](http://127.0.0.1:4399/#682ebb45252cfb11a100)
- Preferences fall back to defaults when stored JSON, its version or the identity scope is invalid. [Inspect the test](http://127.0.0.1:4399/#85b1b5fa551da8c202c4)

332 cases have automated screening only. 46 files with screened cases have no linked behavior in this module.

<details><summary>Files to review</summary>

- [backend/scripts/change-impact.test.mjs](http://127.0.0.1:4399/#6afa78f6e8d24100c9c5)
- [backend/scripts/check-architecture.test.mjs](http://127.0.0.1:4399/#165b3c53d0f7a6f90663)
- [backend/scripts/smart-tests.test.mjs](http://127.0.0.1:4399/#619027070344ea98b920)
- [backend/tests/integration/diagnostic-signals/health-transition.api.test.ts](http://127.0.0.1:4399/#5829bcf2cc92fc54dde2)
- [backend/tests/integration/diagnostic-signals/http-observation.api.test.ts](http://127.0.0.1:4399/#a39e4920fec92b503b81)
- [backend/tests/integration/infra/company-actor.test.ts](http://127.0.0.1:4399/#4c9460681701664fee6a)
- [backend/tests/integration/infra/database-time.test.ts](http://127.0.0.1:4399/#527437dd8ebac401feb7)
- [backend/tests/integration/infra/fixture-conformance.test.ts](http://127.0.0.1:4399/#157e6d6d9be403660641)
- [backend/tests/integration/infra/openapi.docs.test.ts](http://127.0.0.1:4399/#0b312bd43dd35a2f2673)
- [backend/tests/integration/infra/platform-network-boundary.api.test.ts](http://127.0.0.1:4399/#6507bd1701b4528e4644)
- [backend/tests/integration/infra/world-reset.test.ts](http://127.0.0.1:4399/#2a3e1edadf69f1d22fa7)
- [backend/tests/unit/architecture/module-boundaries.test.ts](http://127.0.0.1:4399/#1f45f9abd63a553d6db9)
- [backend/tests/unit/config/platform-boundary-config.test.ts](http://127.0.0.1:4399/#15a57fe31926d1d7fa3d)
- [backend/tests/unit/diagnostic-signals/diagnostic-signal.catalog.test.ts](http://127.0.0.1:4399/#6914f3362966d93aa712)
- [backend/tests/unit/diagnostic-signals/error-cause-chain.test.ts](http://127.0.0.1:4399/#e999165e8f3ced5ada3b)
- [backend/tests/unit/diagnostic-signals/generate-catalog-reference.test.ts](http://127.0.0.1:4399/#b2d55ff4ef4875b9728e)
- [backend/tests/unit/diagnostic-signals/log-timestamp.test.ts](http://127.0.0.1:4399/#efcb05e4e9982181725e)
- [backend/tests/unit/diagnostic-signals/observation-context.test.ts](http://127.0.0.1:4399/#917d0b284ae91867ab6c)
- [backend/tests/unit/diagnostic-signals/pretty-log-options.test.ts](http://127.0.0.1:4399/#4317af2d3fb688d1b9e6)
- [backend/tests/unit/diagnostic-signals/process-fault-handler.test.ts](http://127.0.0.1:4399/#e5154eb1803fffdef202)
- [backend/tests/unit/diagnostic-signals/readiness.test.ts](http://127.0.0.1:4399/#621001596c461e06cdcf)
- [backend/tests/unit/diagnostic-signals/system-fault-signals.test.ts](http://127.0.0.1:4399/#c39337f0a23b875d844f)
- [backend/tests/unit/diagnostic-signals/telemetry-adapters.test.ts](http://127.0.0.1:4399/#ae9baa644fe7393570f1)
- [backend/tests/unit/diagnostic-signals/worker-observation-context.test.ts](http://127.0.0.1:4399/#33140c238af81481c288)
- [backend/tests/unit/infrastructure/http/audience-documents.test.ts](http://127.0.0.1:4399/#50b8f370ca3330f45261)
- [backend/tests/unit/infrastructure/http/final-output.test.ts](http://127.0.0.1:4399/#abb9036015cd59758715)
- [backend/tests/unit/infrastructure/http/middlewares/error-handler.test.ts](http://127.0.0.1:4399/#79d9726c8664bb5582ba)
- [backend/tests/unit/infrastructure/http/route-contract-surface.test.ts](http://127.0.0.1:4399/#f24778633db29d14e7e5)
- [backend/tests/unit/infrastructure/http/route-contract.test.ts](http://127.0.0.1:4399/#44e6410723dedbed05f2)
- [backend/tests/unit/logging/dev-request-detail.test.ts](http://127.0.0.1:4399/#53030fe72eaab9112df1)
- [backend/tests/unit/migrations/company-lifecycle-cutover.test.ts](http://127.0.0.1:4399/#7bd51a5aa24a662a0e67)
- [backend/tests/unit/test-infra/object-inventory.test.ts](http://127.0.0.1:4399/#31df105616301c2015e4)
- [backend/tests/unit/test-infra/postgres-error.test.ts](http://127.0.0.1:4399/#343153400e90c06d92a5)
- [backend/tests/unit/test-infra/test-cluster-guard.test.ts](http://127.0.0.1:4399/#3aee4aa6d24dd7b155a6)
- [ui/scripts/check-architecture.test.mjs](http://127.0.0.1:4399/#7e3a9bd393c94abd8e02)
- [ui/scripts/check-audience-boundaries.test.mjs](http://127.0.0.1:4399/#b082334c0d852601d956)
- [ui/scripts/check-operation-reachability.test.mjs](http://127.0.0.1:4399/#147f6bccec70f52861e5)
- [ui/scripts/check-retired-surface.test.mjs](http://127.0.0.1:4399/#1d1964d6484c799e30af)
- [ui/scripts/smart-tests.test.mjs](http://127.0.0.1:4399/#de1d8b321ca87de03b51)
- [ui/scripts/test-explorer/catalog.test.mjs](http://127.0.0.1:4399/#6761cf0e1fe02803bac3)
- [ui/scripts/test-explorer/documentation.test.mjs](http://127.0.0.1:4399/#e860ff509197ed9d2346)
- [ui/scripts/test-explorer/insights.test.mjs](http://127.0.0.1:4399/#da75ca6f285555babda8)
- [ui/scripts/test-explorer/review.test.mjs](http://127.0.0.1:4399/#7780129fcfd517d22108)
- [ui/scripts/test-explorer/runner.test.mjs](http://127.0.0.1:4399/#adf21c4c52f32689c5b9)
- [ui/scripts/vendor-openapi.test.mjs](http://127.0.0.1:4399/#fcff942fa0ffb967aa3f)
- [ui/src/shared/config/table-pagination.test.ts](http://127.0.0.1:4399/#8bed86c06eecbaa48047)

</details>

## Leads

Backend · Integration (112) · Backend · Unit (59) · UI · E2E (19) · UI · Unit (86)

- Lead detail includes the primary contact, up to 50 activities and conversion eligibility. [Inspect the test](http://127.0.0.1:4399/#b5b512b2116d8f799fd0)
- Converted leads refuse edits. Moving a lead to LOST stores loss facts and archives the lead. [Inspect the test](http://127.0.0.1:4399/#2c2bb7f1639e21139cb7)
- A manual lead activity requires a nonblank note of at most 1,000 characters. [Inspect the test](http://127.0.0.1:4399/#250843c3538e45bd7bc9)
- Lead contact updates reject conflicting email or phone values and skip collision lookup when neither email nor phone is supplied. [Inspect the test](http://127.0.0.1:4399/#1e4ee870d77f40a89a74)
- The review screen rechecks conversion eligibility before sending approval. [Inspect the test](http://127.0.0.1:4399/#963ed14dfc9a5cdcaa2c)

254 cases have automated screening only. 19 files with screened cases have no linked behavior in this module.

<details><summary>Files to review</summary>

- [backend/tests/integration/leads/convert-domain-readiness.api.test.ts](http://127.0.0.1:4399/#31bd7d79f0a182550e64)
- [backend/tests/integration/leads/lead-conversion-requests.api.test.ts](http://127.0.0.1:4399/#cb3bc5fa8d4c94b20be2)
- [backend/tests/integration/leads/lead-conversion-results.storage.test.ts](http://127.0.0.1:4399/#3e21f3ce0d5ccf6e7d45)
- [backend/tests/integration/leads/lead-owner-onboarding.api.test.ts](http://127.0.0.1:4399/#b8aa2072ca33aef6a714)
- [backend/tests/integration/leads/lead-platform-authority.api.test.ts](http://127.0.0.1:4399/#41ce557f79a7cb91cbaa)
- [backend/tests/integration/notifications/conversion-notifications.test.ts](http://127.0.0.1:4399/#c5c3e6e32fbc8aee935f)
- [backend/tests/integration/notifications/lead-created-notification.test.ts](http://127.0.0.1:4399/#7ca43bb354e245a5f832)
- [backend/tests/unit/leads/add-activity.test.ts](http://127.0.0.1:4399/#bfc80031ff5809bd9028)
- [backend/tests/unit/leads/delete-activity.test.ts](http://127.0.0.1:4399/#3fcfef16242814415327)
- [backend/tests/unit/leads/delete-contact.test.ts](http://127.0.0.1:4399/#45cbf7efa31804fc92c1)
- [backend/tests/unit/leads/lead-conversion-approval.test.ts](http://127.0.0.1:4399/#fa21226c449930c8f050)
- [backend/tests/unit/leads/lead-service.test.ts](http://127.0.0.1:4399/#6f9295404f21ccb154f6)
- [ui/src/features/platform-conversion-setup/model/setup.test.ts](http://127.0.0.1:4399/#16c9f0f22385a6fd679e)
- [ui/src/pages/platform/conversion-requests/ui/crm-request-detail-page.test.tsx](http://127.0.0.1:4399/#b39b0921b3a021699951)
- [ui/src/pages/platform/conversion-requests/ui/crm-requests-page.test.tsx](http://127.0.0.1:4399/#660e2cc3c9fd2762e0e7)
- [ui/src/pages/platform/lead-detail/api/crm.test.ts](http://127.0.0.1:4399/#b9ff5f130ab5c638f5f5)
- [ui/src/pages/platform/lead-detail/ui/crm-lead-detail-page.test.tsx](http://127.0.0.1:4399/#009c00b60df3a7418b92)
- [ui/src/pages/platform/leads/ui/crm-leads-page.test.tsx](http://127.0.0.1:4399/#46eb63d4d041fde1559a)
- [ui/tests/e2e/platform-leads.spec.ts](http://127.0.0.1:4399/#702a16784d854acf526d)

</details>

## Notifications

Backend · Integration (60) · Backend · Unit (71) · UI · E2E (4) · UI · Unit (90)

- Successful notification delivery may trigger a retention sweep. Rejected publishes skip it and sweep failure cannot fail delivery. [Inspect the test](http://127.0.0.1:4399/#9d1ddb0355bcd3b452e6)

220 cases have automated screening only. 32 files with screened cases have no linked behavior in this module.

<details><summary>Files to review</summary>

- [backend/tests/integration/notifications/company-activation-notification.test.ts](http://127.0.0.1:4399/#c8b99461aa3e707556b4)
- [backend/tests/integration/notifications/notification-content-rls.test.ts](http://127.0.0.1:4399/#f8ef4d1a65d6fcab575c)
- [backend/tests/integration/notifications/notification-erasure.test.ts](http://127.0.0.1:4399/#6c77097ef1e6d0139c7f)
- [backend/tests/integration/notifications/notification-feed.api.test.ts](http://127.0.0.1:4399/#8674645935fb5b5d8ed7)
- [backend/tests/integration/notifications/notification-feed.performance.test.ts](http://127.0.0.1:4399/#d7af49138e82aef96d83)
- [backend/tests/integration/notifications/notification-feed.platform.test.ts](http://127.0.0.1:4399/#a888fa0eb2bc2a76503e)
- [backend/tests/integration/notifications/notification-retention.test.ts](http://127.0.0.1:4399/#a1cd0575e27563f57fd5)
- [backend/tests/integration/notifications/notification-settings.api.test.ts](http://127.0.0.1:4399/#c76b895b28cbf9567ee6)
- [backend/tests/integration/notifications/notify-delivery.test.ts](http://127.0.0.1:4399/#1b6e22f2c7118f84377b)
- [backend/tests/integration/notifications/user-joined-notification.test.ts](http://127.0.0.1:4399/#03ad553289b86c3d1f3b)
- [backend/tests/unit/notifications/generate-notification-type-reference.test.ts](http://127.0.0.1:4399/#3c4a0f189a351271b572)
- [backend/tests/unit/notifications/notification-config.test.ts](http://127.0.0.1:4399/#9acb930285c54ecfe865)
- [backend/tests/unit/notifications/notification-type.catalog.test.ts](http://127.0.0.1:4399/#a27f2d14dc013e506c42)
- [backend/tests/unit/notifications/notify.test.ts](http://127.0.0.1:4399/#7512e2c3e52ff0107ba2)
- [backend/tests/unit/notifications/routing-override.test.ts](http://127.0.0.1:4399/#e6c3bec17c42ef919515)
- [backend/tests/unit/notifications/shipped-notification-types.test.ts](http://127.0.0.1:4399/#b5c09527b0d3724ff8e9)
- [backend/tests/unit/notifications/validate-publish.test.ts](http://127.0.0.1:4399/#f0d12b69ad11dab30791)
- [ui/src/features/notification/api/notification-feed.test.tsx](http://127.0.0.1:4399/#e51eaae0eafaf40cc731)
- [ui/src/features/notification/api/notification-lifecycle.test.tsx](http://127.0.0.1:4399/#4530100710582958581f)
- [ui/src/features/notification/api/unread-count.test.tsx](http://127.0.0.1:4399/#2f6b5d20848912346e7a)
- [ui/src/features/notification/lib/use-notification-arrivals.test.tsx](http://127.0.0.1:4399/#524597ee4a90b8e96e81)
- [ui/src/features/notification/model/notification-arrivals.test.ts](http://127.0.0.1:4399/#72c780d55dd833c7a28d)
- [ui/src/features/notification/model/notification-copy.test.ts](http://127.0.0.1:4399/#e3c67029e492b145049d)
- [ui/src/features/notification/ui/notification-bell.test.tsx](http://127.0.0.1:4399/#b96d8162c14ef44ab721)
- [ui/src/features/notification/ui/notification-row.test.tsx](http://127.0.0.1:4399/#97682f8daf5cb03a296b)
- [ui/src/features/notification/ui/notification-shapes.test.tsx](http://127.0.0.1:4399/#96fd2309c6e0043ba64c)
- [ui/src/features/notification/ui/notification-tier-badge.test.tsx](http://127.0.0.1:4399/#9fbf8d3f3187c5061c8e)
- [ui/src/features/notification/ui/notification-toaster.test.tsx](http://127.0.0.1:4399/#7715d540eb4bf3cddb73)
- [ui/src/pages/company/notification-routing/ui/notification-routing-page.test.tsx](http://127.0.0.1:4399/#48787c04db097b0b938e)
- [ui/src/pages/platform/notifications/api/notification-settings.test.ts](http://127.0.0.1:4399/#ec4b34affb0fee9a7cda)
- [ui/src/pages/platform/notifications/ui/notification-settings.test.tsx](http://127.0.0.1:4399/#ddb52302835e2923b939)
- [ui/tests/e2e/platform-notifications.spec.ts](http://127.0.0.1:4399/#0890c44dfbc7e60ec05a)

</details>

## Organization

Backend · Integration (55) · Backend · Unit (16) · UI · E2E (9) · UI · Unit (15)

- Branch name, city and country are trimmed, must be nonblank and accept at most 120 input characters. An empty patch fails. [Inspect the test](http://127.0.0.1:4399/#d5f95dcd96223522c697)
- Active branch names are case-insensitively unique within a Company and can be reused after deletion. [Inspect the test](http://127.0.0.1:4399/#d5f95dcd96223522c697)
- A current employee blocks branch deletion. A former employee can retain a deleted branch but must replace or clear it on return. [Inspect the test](http://127.0.0.1:4399/#d5f95dcd96223522c697)
- Department names are trimmed, nonblank and limited to 120 characters. Active names are case-insensitively unique per Company. Empty patches fail. [Inspect the test](http://127.0.0.1:4399/#051b06e1dae637f0cc55)
- Departments are ordered by lowercased name then public ID. Mutations record audit events. [Inspect the test](http://127.0.0.1:4399/#051b06e1dae637f0cc55)
- A current employee blocks department deletion. A former employee can retain a deleted department but must replace or clear it on return. [Inspect the test](http://127.0.0.1:4399/#051b06e1dae637f0cc55)
- Onboarding owners can manage jobs. Read-only Companies can list jobs but cannot create or delete them. [Inspect the test](http://127.0.0.1:4399/#b8a02306ba5fc65de89c)
- Job lookup excludes deleted jobs and jobs owned by another Company. Unknown IDs yield no job. [Inspect the test](http://127.0.0.1:4399/#b8a02306ba5fc65de89c)
- Job names are trimmed, nonblank and limited to 120 characters. Empty patches fail and active names are unique per Company regardless of case. [Inspect the test](http://127.0.0.1:4399/#b8a02306ba5fc65de89c)
- Jobs are ordered by lowercased name then public ID. [Inspect the test](http://127.0.0.1:4399/#b8a02306ba5fc65de89c)
- The insert trigger opens an employee’s first organization assignment on the hire date. [Inspect the test](http://127.0.0.1:4399/#3e15f25bd3a180745b5d)
- The database rejects overlapping organization assignment periods for the same employee. [Inspect the test](http://127.0.0.1:4399/#ce2df88fa84fe12825f9)
- Employees cannot be their own manager or HR contact. [Inspect the test](http://127.0.0.1:4399/#6a0356c6c8c0d727866e)

69 cases have automated screening only. 4 files with screened cases have no linked behavior in this module.

<details><summary>Files to review</summary>

- [backend/tests/integration/users/organization-assignments-backfill.test.ts](http://127.0.0.1:4399/#dff13dd7e20b0c6857c8)
- [ui/src/pages/company/departments/ui/company-departments-page.test.tsx](http://127.0.0.1:4399/#c4df2239934e602e9802)
- [ui/src/pages/company/jobs/ui/company-jobs-page.test.tsx](http://127.0.0.1:4399/#1946a8acb6834f8967cd)
- [ui/tests/e2e/company-organization.spec.ts](http://127.0.0.1:4399/#198b6780500adc04deb8)

</details>

## Overview

Backend · Integration (16) · Backend · Unit (2) · UI · Unit (14)

- Company overview counts finished setup steps and presents up to three open steps in sequence. [Inspect the test](http://127.0.0.1:4399/#259b7f18523f8db54df9)
- Dashboard progress counts skipped steps as resolved but still counts skipped required work as remaining. [Inspect the test](http://127.0.0.1:4399/#1b89b1e984a7dbf57397)
- The dashboard rounds remaining trial days up, clamps them to zero and hides the count for non-trials. [Inspect the test](http://127.0.0.1:4399/#d690c4fb4a17eae4fc0d)

27 cases have automated screening only. 3 files with screened cases have no linked behavior in this module.

<details><summary>Files to review</summary>

- [backend/tests/integration/overview/overview.api.test.ts](http://127.0.0.1:4399/#47d99c22a51b3358bdac)
- [ui/src/pages/company/dashboard/ui/company-dashboard-page.test.tsx](http://127.0.0.1:4399/#de054f58d2e0a129894e)
- [ui/src/pages/platform/overview/ui/platform-dashboard-page.test.tsx](http://127.0.0.1:4399/#a4449a5235f4a6f92807)

</details>

## People & identity

Backend · Integration (165) · Backend · Unit (109) · UI · E2E (12) · UI · Unit (133)

- Saving a complete profile normalizes legal identifiers, synchronizes the name and records material changes in the audit trail. [Inspect the test](http://127.0.0.1:4399/#e4d58442698e32f5eb32)
- Company timezone defaults to UTC. A valid IANA zone can replace it and the audit records the change. [Inspect the test](http://127.0.0.1:4399/#d1ea6159f8d7160c2f44)
- Inserting an employee opens the first employment period on the hire date through a database trigger. [Inspect the test](http://127.0.0.1:4399/#d04b915ec0a37ce305f2)
- Each employee can have only one open period and one period per start date. When both end fields are supplied, the date cannot precede the start and the reason must be RESIGNED or TERMINATED. [Inspect the test](http://127.0.0.1:4399/#cc269ccc70e66f921035)
- The own-periods endpoint returns the signed-in employee’s history without the private HR note. [Inspect the test](http://127.0.0.1:4399/#219a8a309d38b867bd02)
- Rehire requires a new hire date strictly after the previous leaving date. [Inspect the test](http://127.0.0.1:4399/#55c30b5a8ec435174d12)
- Creation requires a hire date. Bulk creation shares one date across rows and a bulk return supplies a new hire date only to former employees. [Inspect the test](http://127.0.0.1:4399/#e055f23079b8f182207f)
- The insert trigger opens an employee’s first organization assignment on the hire date. [Inspect the test](http://127.0.0.1:4399/#2bff0bc9160a348e0657)
- Bulk employee deletion accepts one to 100 identifiers and isolates a cross-Company refusal to its item. [Inspect the test](http://127.0.0.1:4399/#3f8b00e61d05f543b112)

402 cases have automated screening only. 33 files with screened cases have no linked behavior in this module.

<details><summary>Files to review</summary>

- [backend/tests/integration/company-identity/company-owner-continuity.api.test.ts](http://127.0.0.1:4399/#cac1aaa6c00f623a7bdd)
- [backend/tests/integration/company-identity/company-scope.test.ts](http://127.0.0.1:4399/#84b8e0957085171af2a4)
- [backend/tests/integration/company-identity/company-user-administration.api.test.ts](http://127.0.0.1:4399/#34fdfa53b5d7c45c1ad1)
- [backend/tests/integration/company-identity/users-rls.test.ts](http://127.0.0.1:4399/#754e7b3b222e0cee6edb)
- [backend/tests/integration/company-profiles/company-content-rls.test.ts](http://127.0.0.1:4399/#74f4df180deff1476713)
- [backend/tests/integration/identity-erasure/company-identity-erasure.test.ts](http://127.0.0.1:4399/#a1e13934b040f80f67cd)
- [backend/tests/integration/infra/company-user-fixtures.test.ts](http://127.0.0.1:4399/#b4a29d37d9f040dd9e81)
- [backend/tests/integration/platform-identity/platform-bootstrap.test.ts](http://127.0.0.1:4399/#de38d001314f8daf1c08)
- [backend/tests/integration/platform-identity/platform-roster-administration.api.test.ts](http://127.0.0.1:4399/#20bf886d9e444cca9594)
- [backend/tests/integration/platform-identity/platform-roster-storage.test.ts](http://127.0.0.1:4399/#acf52cf5b2a22daebc23)
- [backend/tests/unit/diagnostic-signals/observation-identity.test.ts](http://127.0.0.1:4399/#f09458837a0ebcc903b0)
- [backend/tests/unit/identity-erasure/erasure-provenance-inventory.test.ts](http://127.0.0.1:4399/#12feec51637bbb52e2c8)
- [backend/tests/unit/identity-erasure/run-identity-erasure.test.ts](http://127.0.0.1:4399/#28ea359ee62bb43b61fe)
- [backend/tests/unit/users/bulk-create-users.test.ts](http://127.0.0.1:4399/#67db0eb1e5dd245d71fc)
- [backend/tests/unit/users/bulk-update-users.test.ts](http://127.0.0.1:4399/#7d1ae6fc0ccd847dcd3c)
- [backend/tests/unit/users/create-user.test.ts](http://127.0.0.1:4399/#0a3d956add5b0d938762)
- [backend/tests/unit/users/delete-user.test.ts](http://127.0.0.1:4399/#1fb1fb840568088e6be2)
- [backend/tests/unit/users/generate-employee-code.test.ts](http://127.0.0.1:4399/#592881d86361e7a60116)
- [backend/tests/unit/users/get-user.test.ts](http://127.0.0.1:4399/#67f052d8e573f0a176c4)
- [backend/tests/unit/users/get-users.test.ts](http://127.0.0.1:4399/#ae68015b4e4b0f43da03)
- [backend/tests/unit/users/update-user.test.ts](http://127.0.0.1:4399/#4690aba8ec44b015b8e2)
- [backend/tests/unit/users/users.domain.test.ts](http://127.0.0.1:4399/#4c59b1268388144af589)
- [ui/src/features/dev-persona-switcher/model/switch-persona.test.ts](http://127.0.0.1:4399/#3e49f0292e99de2816c7)
- [ui/src/pages/company/people/model/roster.test.ts](http://127.0.0.1:4399/#652b52a580f72db77ef6)
- [ui/src/pages/company/people/ui/create-person-dialog.test.tsx](http://127.0.0.1:4399/#cd2eba82e4bc3c4b76e3)
- [ui/src/pages/company/person/model/person.test.ts](http://127.0.0.1:4399/#a4548c8e309bb2e44baf)
- [ui/src/pages/company/person/ui/person-page.test.tsx](http://127.0.0.1:4399/#1b0a7d5c676abfc6ff86)
- [ui/src/pages/company/profile/ui/company-profile-page.test.tsx](http://127.0.0.1:4399/#b981f9a36e1858fae29f)
- [ui/src/pages/platform/people/model/roster.test.ts](http://127.0.0.1:4399/#5afc6f4a6b4dbf22104d)
- [ui/src/pages/platform/people/ui/people-page.test.tsx](http://127.0.0.1:4399/#e81740c5f3903baa02b0)
- [ui/src/pages/platform/person/ui/person-page.test.tsx](http://127.0.0.1:4399/#4ffa38973158865e929c)
- [ui/tests/e2e/company-people.spec.ts](http://127.0.0.1:4399/#7f5716f892f5b17bf29c)
- [ui/tests/e2e/platform-people.spec.ts](http://127.0.0.1:4399/#94924e5113d6798a3845)

</details>

## Plans & subscriptions

Backend · Integration (35) · Backend · Unit (36) · UI · E2E (17) · UI · Unit (50)

- The public catalog excludes soft-deleted plans. [Inspect the test](http://127.0.0.1:4399/#33a6a6853d27eb36900a)
- The public route forces active plans even when the caller omits an activity filter. [Inspect the test](http://127.0.0.1:4399/#33a6a6853d27eb36900a)
- The browser loads the public catalog without supplying an active flag. A fresh request excludes plans deactivated since the last fetch. [Inspect the test](http://127.0.0.1:4399/#33a6a6853d27eb36900a)
- After soft deletion, plan detail returns no plan and the platform list omits it. [Inspect the test](http://127.0.0.1:4399/#7702c65c39cfa5717df8)
- A deleted plan price cannot be retrieved or selected as the effective price. [Inspect the test](http://127.0.0.1:4399/#8ea5315418bad5137f69)
- Effective pricing matches currency, billing interval and interval count, defaulting the count to one. [Inspect the test](http://127.0.0.1:4399/#ac454f62b0fc2ecc3303)
- Plan detail and listing include nested active prices. [Inspect the test](http://127.0.0.1:4399/#91135baadef255bd5cca)
- Plan detail returns a null effective price without both currency and billing interval. [Inspect the test](http://127.0.0.1:4399/#e2d489e84ee663cfaaef)
- Required default-plan seeding blocks readiness if duplicate recovery finds no matching plan. [Inspect the test](http://127.0.0.1:4399/#e4fef02b9225c6c670ed)
- HTTP plan creation requires name, duration and features. Internal validation defaults omitted features to an empty list. [Inspect the test](http://127.0.0.1:4399/#e44c3bfcdc2a521cb9a0)
- Public callers cannot opt into private plans. [Inspect the test](http://127.0.0.1:4399/#33a6a6853d27eb36900a)
- Anonymous callers can list published plans. The browser uses the public request path without session credentials. [Inspect the test](http://127.0.0.1:4399/#33a6a6853d27eb36900a)
- The customer-facing catalog uses the public route and exposes only published plan data. [Inspect the test](http://127.0.0.1:4399/#33a6a6853d27eb36900a)
- Pricing requires an active, undeleted parent plan and ignores inactive or deleted price rows. [Inspect the test](http://127.0.0.1:4399/#ddaa6cee0bee5a9b3fd3)
- The dedicated effective-price endpoint requires both currency and billing interval. [Inspect the test](http://127.0.0.1:4399/#c5e41bb048c470250a98)
- A plan update can change its description but leaves duration unchanged. [Inspect the test](http://127.0.0.1:4399/#274dffa7b62c37de96a0)

112 cases have automated screening only. 11 files with screened cases have no linked behavior in this module.

<details><summary>Files to review</summary>

- [backend/tests/integration/company-subscriptions/company-subscriptions.api.test.ts](http://127.0.0.1:4399/#d3f2cf8032e735a3261f)
- [backend/tests/integration/notifications/subscription-changed-notification.test.ts](http://127.0.0.1:4399/#e712653ce1aab1f95f91)
- [backend/tests/unit/plans/create-plan.test.ts](http://127.0.0.1:4399/#512b6bb4292ef683d617)
- [backend/tests/unit/plans/limits.schemas.test.ts](http://127.0.0.1:4399/#b0adcaed88d551b3f43c)
- [backend/tests/unit/plans/money.test.ts](http://127.0.0.1:4399/#88189525e5d44083214e)
- [backend/tests/unit/plans/plan-price.validation.test.ts](http://127.0.0.1:4399/#ddbabef9e1423b3a57b6)
- [backend/tests/unit/plans/update-plan.test.ts](http://127.0.0.1:4399/#e492d994ac54e00fe014)
- [ui/src/pages/platform/plans/api/catalogue.test.ts](http://127.0.0.1:4399/#bbcac86deca704ddc474)
- [ui/src/pages/platform/subscriptions/ui/platform-subscriptions-page.test.tsx](http://127.0.0.1:4399/#8ce1d76d3cc74ac3286e)
- [ui/src/pages/public-plans/ui/public-plans-page.test.tsx](http://127.0.0.1:4399/#1a713d9c18985616b4d3)
- [ui/tests/e2e/public-plans.spec.ts](http://127.0.0.1:4399/#97f12142df3a536e7730)

</details>

## Shared

Backend · Integration (8) · Backend · Runner (15) · Backend · Unit (70) · UI · E2E (10) · UI · Unit (136)

- A viewer’s timezone affects the displayed instant while a calendar hire date keeps its original day. [Inspect the test](http://127.0.0.1:4399/#d23efc3f33939c8ea399)
- Monthly reporting windows begin at UTC midnight on the first, including the January to December rollover. [Inspect the test](http://127.0.0.1:4399/#a854ba0780b56340b5af)

231 cases have automated screening only. 34 files with screened cases have no linked behavior in this module.

<details><summary>Files to review</summary>

- [backend/tests/integration-runner/partition.test.ts](http://127.0.0.1:4399/#f122d6c6b1cf0adc443c)
- [backend/tests/integration-runner/worker-count.test.ts](http://127.0.0.1:4399/#7d28920fc77d2c404881)
- [backend/tests/integration/platform-list-search/platform-list-search.api.test.ts](http://127.0.0.1:4399/#57c9de682976a7a6f1c3)
- [backend/tests/unit/shared/date-edge.test.ts](http://127.0.0.1:4399/#b7931b84b875a4be65ae)
- [backend/tests/unit/shared/errors.test.ts](http://127.0.0.1:4399/#7b82f0091052d56b0ac0)
- [backend/tests/unit/shared/pagination.test.ts](http://127.0.0.1:4399/#601ae1a5015f4cf7d038)
- [backend/tests/unit/shared/time-zones.test.ts](http://127.0.0.1:4399/#3930b8141b4f35a0dfec)
- [ui/src/features/command-palette/ui/command-palette.test.tsx](http://127.0.0.1:4399/#f62a5c95917d297aa2ce)
- [ui/src/pages/account/ui/account-workflows.test.tsx](http://127.0.0.1:4399/#b9d71666f84b6dd2b342)
- [ui/src/pages/refusal/ui/request-failure-page.test.tsx](http://127.0.0.1:4399/#900bffa5314f48466539)
- [ui/src/shared/api/cache/audience-query-client.test.ts](http://127.0.0.1:4399/#2920d8a8ff93c23a22e2)
- [ui/src/shared/api/contracts/contract-runtime.test.ts](http://127.0.0.1:4399/#40fae8ccebf0f1c097a7)
- [ui/src/shared/api/contracts/contract.test.ts](http://127.0.0.1:4399/#17f2166c40ac6dae42e4)
- [ui/src/shared/api/errors/error-mapper.test.ts](http://127.0.0.1:4399/#703e12a3b829b42dee77)
- [ui/src/shared/api/errors/mutation-outcome.test.ts](http://127.0.0.1:4399/#2a839328ff8050466d4c)
- [ui/src/shared/api/transport/audience-client.test.ts](http://127.0.0.1:4399/#e62b9a5c32a48cd5a9c6)
- [ui/src/shared/api/transport/company-operation.test.ts](http://127.0.0.1:4399/#4fdf3e0e20c18149b61d)
- [ui/src/shared/api/transport/operation-request.test.ts](http://127.0.0.1:4399/#f636bc64da10623fcf98)
- [ui/src/shared/api/transport/operation-response.test.ts](http://127.0.0.1:4399/#5bfec659ecfa39f8428a)
- [ui/src/shared/api/transport/public-api.test.ts](http://127.0.0.1:4399/#c099d6c288e3cce6a0a2)
- [ui/src/shared/i18n/direction.test.ts](http://127.0.0.1:4399/#e0e944721cf4fe348f72)
- [ui/src/shared/i18n/field-error-map.test.ts](http://127.0.0.1:4399/#b348a269190dfe4bd6b1)
- [ui/src/shared/lib/page-navigation.test.ts](http://127.0.0.1:4399/#2402cef3f6d2d477186b)
- [ui/src/shared/ui/country-state-select.test.tsx](http://127.0.0.1:4399/#fd7dff25d110d5b90fef)
- [ui/src/shared/ui/dialog.test.tsx](http://127.0.0.1:4399/#5728a71ad1636b2c7c3e)
- [ui/src/shared/ui/refusal-surface.test.tsx](http://127.0.0.1:4399/#17ceba5e2daf74a4cc94)
- [ui/src/shared/ui/select.test.tsx](http://127.0.0.1:4399/#06a6d70945f78bdef31c)
- [ui/src/shared/ui/table-pagination.test.tsx](http://127.0.0.1:4399/#0f74d146b6e78e3dccaf)
- [ui/src/shared/ui/truncated-text.test.tsx](http://127.0.0.1:4399/#885b3c7cc902f36107b4)
- [ui/src/widgets/app-shell/model/nav-items.test.tsx](http://127.0.0.1:4399/#9c5be84e2e3d863545cd)
- [ui/src/widgets/app-shell/ui/sidebar.test.tsx](http://127.0.0.1:4399/#3ec1c9efdf8bc8748b78)
- [ui/tests/e2e/company-communications.spec.ts](http://127.0.0.1:4399/#df3549a9483ec20e0d45)
- [ui/tests/e2e/foundation.spec.ts](http://127.0.0.1:4399/#1a9597f9584b0ca08b01)
- [ui/tests/e2e/platform-refusals.spec.ts](http://127.0.0.1:4399/#9f87f1463b68986f0696)

</details>
