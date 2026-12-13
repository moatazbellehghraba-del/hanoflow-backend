# Task 2.7 final acceptance, cleanup and merge preparation

Finalization date: 2026-12-02 (Africa/Lagos); machine evidence retains UTC timestamps.
The initial automated run was verification-only. This approved finalization updates
existing documentation and cleans manual fixtures; no production implementation,
test assertion, migration, dependency or lockfile changed. No staging, commit,
push, merge, deployment or Task 2.8.

## Executive result

**Final status, 2026-12-02.** PR #6 merged into main at
`e81956b4d12c4a3265e779e7062f9ad09fadf004` at 13:04:23 UTC. Hosted Backend CI
run 46887571853 succeeded on `a185010` for `checks`, `database` and `redis`.
The local final baseline is **497 tests in 32 suites**. The earlier manual,
automated and browser checkpoints below retain their recorded scope and results.
[PR #6](https://github.com/moatazbellehghraba-del/hanoflow-backend/pull/6) · [Backend CI run](https://github.com/moatazbellehghraba-del/hanoflow-backend/actions/runs/46887571853)

**CI bootstrap verification, 2026-12-02.** The database job on PR #6
at `b73ff28` failed when migration 1 required database CREATE after hardening.
The corrected preparation passed locally from empty PostgreSQL 18 databases.
All six test migrations finished with their original checksums, all twelve RLS
tables retained forced policies, and the restricted runtime verifier passed.
The fresh run passed 497 tests in 32 suites, including the new migrator
privilege regression. The acceptance totals below describe the earlier run.
[Fresh database report](TASK-2.7-HOSTED-CI-INVESTIGATION.md)

**All automated checks passed:** 496 existing tests across 32 suites, plus
85 supplemental real HTTP assertions and 40 preflight/security assertions.
The supplemental assertions are not additional Jest tests and are not included
in the 496 count. No application defect was reproduced.

**Earlier local acceptance checkpoint, 2026-12-02.**
Accepted evidence: 496 automated tests/32 suites, 85 supplemental real HTTP
assertions, 40 preflight/security assertions and 35 real-browser assertions with
zero failures. Browser: Microsoft Edge 158.0.4370.45, isolated headless context,
standalone playwright-core 1.65.2 installed outside the repository with approval.
Native REST, GraphQL, session management, tenant isolation, refresh rotation/replay,
cookie storage/HttpOnly/scope, CSRF and actual browser CORS were verified.
Local HTTP acceptance does not certify production HTTPS/Secure-cookie enforcement.

The manifest-owned Postman fixtures were removed through the guarded cleanup
utility: 2 users/tenants/memberships/credentials/roles, 7 sessions, 10 access tokens,
10 refresh tokens, 13 audit events and related role mappings. The manifest was
removed by the utility. Unrelated records, development data, six active migrations
and historical checksums were preserved. No acceptance listeners remain on3000/5173.

Merge preparation found two identical authentication CI blocks with duplicate
auth_redis IDs. The owner-approved correction removed only the second block on
2026-12-02; local YAML/schema/reference/preservation checks passed. The local CI
blocker was resolved before hosted verification. Production advisory
GHSA-7mx3-vvmw-hjmv, hosting/TLS/proxy, Secure-cookie verification, compromised-
password screening, client coordination and operational restrictions remain.

The founder's listed Postman results are recorded as user-reported manual passes.
Only the explicitly executed automated checks below are independently verified;
incomplete manual checks are not relabeled as manually passed.

## Environment and preservation

Verified `feature/authentication-api`, HEAD
`7cd0a9e496067a74a1daf863d080e8819e9fa008`. The working tree already contained the
uncommitted Task 2.7 implementation; it was preserved. Node 24.22.3/npm 11.19.1 ran
from `C:\dev-tools\node24`, with process-local PATH only. System Node and permanent
PATH were untouched.

Actual database connections used the guarded PostgreSQL instance at
127.0.0.1:5434, separate `hanoflow_test` and the expected restricted runtime/fixture
roles. Administration was limited to controlled read-only snapshots and the
existing rollback-only privilege fault tool. Normal Nest DI received no privileged
client or privileged environment fallback.

All three containers were healthy before and after: HanoFlow PostgreSQL,
development Redis6380 and marked isolated Redis6381. IDs, volume mounts and
loopback bindings were unchanged. Only the existing guarded test Redis lifecycle
was exercised by its suites; no development/unrelated service was stopped or
reconfigured. No new dependency, volume, container, database or browser package was
installed or created.

Both databases retain six finished active migrations, matching the accepted file
checksums and security catalog. Test history also retains its previously known
rolled-back Task 2.6 attempt (seven total history rows, six active migrations).
No migration was applied in this verification. Migration six remains
`20261127220000_authentication_credential_access`, SHA-256
`4195005e74266e1c8dcba92dbdcce8c45623be39e0f23d7b4f88fe901bca74a9`.

The manual server originally owned port3000 (PID11960) and its fixture manifest
was present. The owner explicitly approved temporary stop/restart while preserving
fixtures. The documented auth suite was run on that port, without port/security
workarounds. The final guarded launcher is PID20688, bound127.0.0.1:3000, with
readiness200. The original terminal process was not reused; the same guarded
launcher and existing manifest were restored in a hidden background process.

Before/after all-table row seals were computed with an ephemeral in-memory HMAC
key. No row content, row seal, password, credential, cookie value or database
connection secret was exported. Every existing development and test row was
byte-identical after cleanup. The manual manifest was byte-identical.
Initial and final test counts: User2, Tenant2, Membership2, PasswordCredential2,
Session7, AccessToken10, RefreshToken10, AuditEvent13, Role2, Permission5,
MembershipRole2, RolePermission10. Development retains Permission5 and zero rows
in the other application tables. Existing manual records were never used as
acceptance identities.

## Expected versus actual acceptance matrix

Every row below passed through the actual restricted application, test PostgreSQL
and marked Redis, except the explicitly labeled offline/unverified browser items.
Existing real authentication tests also exercised actual default-deny guards,
nested resolvers and test-only undeclared handlers.

| Area                            | Expected                                                              | Observed                                                                                       |
| ------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| A: initial identity             | Fresh IDENTITY session, version1                                      | 200; persisted IDENTITY/version1                                                               |
| A: bad version                  | 409 CONTEXT_MISMATCH, no consumption/mutation                         | 409/code matched; full session unchanged, current refresh unconsumed                           |
| A: wrong expected tenant        | Reject stale/wrong expected tenant without mutation                   | 409/code matched; full session unchanged, current refresh unconsumed                           |
| A: correct selection afterward  | Success using the same current pair                                   | 200; session ID unchanged; version exactly2                                                    |
| A: expiry                       | Selection preserves idle, absolute and lastActivityAt                 | All three persisted timestamps exactly unchanged                                               |
| A: previous/current credentials | Previous access rejected; current tenant/OWNER permissions correct    | Old access401; current me200; tenant and exact five-permission ceiling matched                 |
| B: own listing                  | Multiple own sessions visible; foreign session absent                 | Both controlled own IDs present; foreign ID absent                                             |
| B: individual revoke            | Own target204; target access/refresh fail; others work                | 204; target access401/refresh401; caller and other user me200                                  |
| B: foreign/unknown targets      | Safe404; no foreign revocation                                        | Both404; other user remained unrevoked/usable                                                  |
| C: logout-all                   | Two independently active sessions revoked                             | Both me200 before action; logout-all204; both access401 and refresh401 afterward               |
| C: other user                   | Remains functional after logout-all                                   | Other me200 and refresh200                                                                     |
| D: rotation/replay              | Rotate, replay consumed refresh, revoke whole affected session        | Rotation200/same ID; replay401; durable REFRESH_REPLAY                                         |
| D: latest/unrelated pairs       | Latest access/refresh fail; unrelated session works                   | Latest access401/refresh401; unrelated me200/refresh200                                        |
| E: membership isolation         | Each user sees only its own tenant                                    | Each list contained exactly its own eligible membership                                        |
| E: unauthorized selection       | Denied without changing session or consuming refresh                  | Denied; full caller session unchanged; fresh refresh retained; foreign session stayed IDENTITY |
| E: recovery/no leakage          | Authorized selection still works, no foreign identities exposed       | Own selection200; DTO contained no foreign user/tenant IDs                                     |
| F: GraphQL health               | Public query works                                                    | health status ok without credentials                                                           |
| F: protected/mixed queries      | Public health must not authorize me/myMemberships                     | UNAUTHENTICATED on protected fields; me null; health remained public                           |
| F: selected queries             | Authenticated me and myMemberships use selected current context       | Exact user/tenant/version2/membership and OWNER permissions matched; no GraphQL errors         |
| F: default deny                 | Unlisted REST/nested GraphQL handlers require authentication          | Existing real suite's undeclared handler and nested guard tests passed                         |
| G: browser login                | Cookie-only credentials, no token JSON                                | HTTP200; no accessToken/refreshToken fields                                                    |
| G: cookie attributes            | HttpOnly, Lax, Path=/, no Domain                                      | Both development cookies matched; no Secure only under explicit local HTTP exception           |
| G: production configuration     | Secure, __Host names, matching secure cleanup                         | Existing offline production formatter/clear and spoofed TLS rejection tests passed             |
| G: browser lifecycle            | Cookie me, rotation, logout, cleanup                                  | me200; refresh200/same session; rotated cookie usable; logout204; access/refresh401 afterward  |
| G: CSRF/origin                  | Reject missing/incorrect CSRF and nonexact origins before consumption | 403; exact localhost:51730 denied; same refresh succeeded afterward                            |
| G: CORS                         | Exact allowed origin with credentials; no unauthorized grant          | Headers matched localhost:5173/credentials true; no allow-origin on rejected origin            |
| G: separation/cache             | Native-cookie mixing rejected; no-store/no ETag                       | Mixed presentation400; current response no-store/no ETag                                       |
| G: actual browser enforcement   | Browser stores/sends HttpOnly cookies and enforces CORS/SameSite      | Not verified; browser automation access unavailable/timed out                                  |

The supplemental matrix produced 85 HTTP assertions. Its A–G named checks also
include repeated status assertions for each independently controlled credential;
no assertions or security requirements were disabled to obtain a pass.

## Existing coverage and newly executed checks

Reviewed and reran `test/authentication.auth-spec.ts` (30 tests),
`test/auth-lookup.database-spec.ts` (13 tests), cookie/config/rate unit tests,
existing session/authorization/RLS suites and the foundation HTTP/GraphQL tests.
Existing coverage already includes current-credential races, strict concurrent
replay, expected version mismatch, selection expiry, session ownership, nested
default deny, browser header/CSRF/CORS/cookie behavior, two-instance admission,
Redis capacity/time/outage/recovery and secret-safe errors/logging.

The separate temporary verifier added the missing end-to-end sequences: wrong
expected tenant plus correct recovery, two independently active sessions followed
by logout-all and four rejected credentials, individual revoke credential rejection
with other sessions still usable, latest pair rejection after replay with an
unrelated same-user session still usable, two-user membership isolation and
nonmutation checks, authenticated selected GraphQL DTOs/OWNER permissions and a
complete browser-cookie HTTP refresh/logout sequence.

The verifier used nine newly allocated users with UUID-owned tenants/memberships/
roles and unique Redis prefix. It reused the real PasswordHasher, unchanged costs,
actual AppModule and restricted runtime; the separate guarded fixture client stayed
outside application DI. Temporary verifier source was removed after execution.
No permanent acceptance account or production handler was added.

## Complete quality gate

All documented commands completed successfully; no skipped suite or forced exit.

| Command/layer          |         Tests | Suites | Jest duration | Result                                                       |
| ---------------------- | ------------: | -----: | ------------: | ------------------------------------------------------------ |
| npm run format:check   |             — |      — |             — | Passed before execution; final evidence formatting rechecked |
| npm run lint           |             — |      — |             — | Passed                                                       |
| npm run typecheck      |             — |      — |             — | Passed                                                       |
| npm run build          |             — |      — |             — | Passed                                                       |
| npm test               |           274 |     23 |      64.674 s | Passed                                                       |
| npm run test:db        |           181 |      7 |      57.084 s | Passed                                                       |
| npm run test:redis     |            11 |      1 |      72.574 s | Passed                                                       |
| npm run test:auth      |            30 |      1 |      53.789 s | Passed                                                       |
| Total existing tests   |       **496** | **32** | **248.121 s** | **Passed**                                                   |
| Supplemental real HTTP | 85 assertions |      — |             — | Passed                                                       |
| Preflight/security     | 40 assertions |      — |             — | Passed                                                       |

Additional successful checks: `db:validate`, migration status and Prisma schema diff
for both databases; neither schema differed. `git diff --check` passed. Existing
`database-negative-check.mjs`, `database-bootstrap-check.mjs` and
`runtime-smoke.mjs` passed. The negative tool retained its twenty transactional
privilege faults and owner rejection; bootstrap remained UUID-owned and cleaned.
Compiled smoke retained healthy/live-unready/wrong-identity and protected REST/
GraphQL behavior. The indexed 20,000-row performance probe was not rerun: its
historical empty-table count expectation is inappropriate while user-owned manual
fixtures are present. Its previously accepted evidence is not claimed as fresh.
The exact source-pinned lookup contract and current effective privileges were
independently verified against both actual runtime logins.

Read-only catalogs matched the prior accepted Task 2.7 catalog for roles,
memberships, database ACLs, tables/RLS, grants, schemas, constraints, default
privileges, function bodies/attributes/ACLs, triggers, policies, column grants and
migration rows/checksums. Current counts were compared to a fresh existing-data
snapshot, not a historical zero-fixture assumption. All12 tables retain ENABLE/
FORCE RLS; only the exact approved definer remains executable by runtime.
A new actual fixture connection to development was rejected with SQLSTATE42501.

Two temporary verifier setup failures were investigated transparently:

1. Initial migration accounting counted the known historical rollback row as an
   active migration. Catalog equality already confirmed it matched accepted
   history. Accounting was corrected to six finished active plus preserved rolled
   back history. No application/schema defect or migration change was involved.
2. The first supplemental native call used Node fetch, which ignores the supplied
   Host override and injects Sec-Fetch-Mode. A local throwaway HTTP receiver
   reproduced both facts without credentials. The application's native rejection
   was correct. The temporary verifier switched to plain node:http for its native
   client, preserving every assertion and transport restriction. Existing full
   quality commands had all passed; they were retained rather than rerun.

The failed attempt evidence remains available. These are verifier setup errors,
not waived application failures. The final corrected execution passed all125
assertions. No product fix was attempted.

## Historical browser limitation and procedure (superseded by the completed run)

Installed computer-use tooling was inspected without installing anything.
The browser inventory reported “browser access host is unavailable.” Desktop
fallback first found the chosen Chrome window had closed, then timed out waiting
for app approval. No browser test page, incognito session or authenticated browser
interaction completed. At this earlier checkpoint desktop/browser enforcement remained
open; the real Edge run below subsequently completed it. HTTP assertions alone cannot prove JavaScript isolation, CORS/SameSite enforcement
or production TLS behavior.

Use existing temporary manual accounts without modifying their records:

1. Keep the restored guarded manual server running. Serve a blank page at exactly
   `http://localhost:5173` using an existing frontend/static server; use a separate
   private browser window. Follow the existing AUTHENTICATION.md instructions.
2. From that page, log in using fetch with `credentials: 'include'`, JSON,
   `X-HanoFlow-Client: browser` and `X-HanoFlow-CSRF: 1`. Enter the existing temporary
   password privately; never put it in history, screenshots, HAR or saved reports.
3. Confirm no tokens in JSON, document.cookie or web storage; inspect HttpOnly,
   host-only, Lax, Path=/ development cookies. Confirm me and refresh work and
   browser preflight grants only the exact approved origin with credentials.
4. Remove CSRF and repeat a mutation:403. From an unapproved origin, confirm the
   browser cannot complete/read the credentialed exchange. A fetch selecting
   native mode must fail even with credentials omitted. Do not spoof forbidden
   Origin or Sec-Fetch headers in browser JavaScript.
5. Logout; confirm matching cookies disappear and me/refresh reject401. Close the
   private test window/static server. Leave the founder's fixture manifest and
   records intact unless cleanup is separately approved.

Production Secure/__Host formatting was tested offline only. Actual HTTPS/proxy
browser acceptance awaits the approved deployment topology. Production release,
GitHub CI/merge and dependency advisory remediation are separate existing gates;
none was performed or bypassed here.

## Cleanup, Git status and evidence

All nine acceptance-owned users and their credentials, sessions, audit records,
tenants, memberships, roles/mappings were removed in FK-safe order. Only the
run-owned Redis namespace was cleaned. Every preexisting row and manual manifest
remained byte-identical; infrastructure identities/volumes/bindings stayed healthy.
The guarded manual server was restored. No existing manual fixture cleanup utility
was invoked and no user-owned fixture was deleted, overwritten or repurposed.

Tracked/untracked production implementation, tests, package/lockfiles, migrations
and PROJECT_ROADMAP content stayed byte-identical to the preflight snapshot.
The already dirty working tree remains dirty; staging is empty. This task's
persistent changes are verification evidence and this report, a progress note,
and the existing AUTH-MEASUREMENTS JSON refreshed by the documented auth suite.
No roadmap checkbox/status was updated. Earlier implementation changes remain
unstaged; they were not authored by this verification run.

Evidence:

- `TASK-2.7-FINAL-AUTOMATED-ACCEPTANCE.json`: final125 passed assertions, command
  references, fresh counts, cleanup/preservation and browser limitation.
- `TASK-2.7-FINAL-AUTOMATED-CATALOG.json`: fresh sanitized roles/ACL/RLS/migration
  catalog, with no application rows or credentials.
- `TASK-2.7-FINAL-AUTOMATED-QUALITY-GATE.json`: all existing integration/security
  commands passed; also retains the first supplemental client's400 setup failure.
  Its overall false flag describes that interrupted verifier attempt, not a
  failing existing Jest suite.
- `TASK-2.7-FINAL-AUTOMATED-PREFLIGHT-ATTEMPT.json`: original historical-rollback
  accounting failure, preserved for transparency.
- `TASK-2.7-AUTH-MEASUREMENTS.json`: fresh safe failure timing measurements.

No implementation change is authorized by this finalization. Local acceptance is
approved; the approved CI correction is complete and all Git operations await approval.
Do not start Task 2.8.

## Completed real-browser acceptance — 2026-12-02

The subsequent run used the installed Microsoft Edge **158.0.4370.45**, real
headless Chromium engine, isolated browser context and **playwright-core 1.65.2**.
The owner separately approved that standalone tool installation under
%LOCALAPPDATA%/HanoFlowBrowserAcceptance, with --ignore-scripts and no browser
downloads or repository dependencies. No administrator permission or restart was
needed. Earlier desktop focus problems and unavailable browser bridge were bypassed
by using this approved supported driver, without weakening browser protections.

**35 assertions passed; zero failed** (28 browser-flow plus7 browser-storage checks).
The run also verified13 environment prerequisites; these do not change the earlier
40-preflight count or the496 Jest-test count. Evidence was returned in sanitized
execution output and reviewed/accepted by the owner; no secret-bearing trace,
profile, screenshot, HAR or credential storage-state file was saved.

| Requirement                            | Actual result                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------ |
| Approved browser origin/login          | localhost5173 to localhost3000 succeeded                                       |
| Browser-managed authentication cookies | Both cookies stored and sent automatically                                     |
| HttpOnly/JavaScript exclusion          | Actual store HttpOnly true; document.cookie excluded auth cookies              |
| SameSite, Path and host-only domain    | Lax, /, localhost with no domain-cookie prefix                                 |
| Local HTTP                             | Development cookies non-Secure as explicitly configured                        |
| Browser JSON and web storage           | No raw access/refresh credentials                                              |
| Authenticated request and refresh      | me200; both cookie values rotated and remained usable                          |
| Session/expiry invariants              | Same session/contextVersion; idle extended, absolute unchanged; expiry bounded |
| CSRF                                   | Missing header403; refresh remained unconsumed                                 |
| Unauthorized origin/actual CORS        | Real browser blocked exchange; session unchanged                               |
| Native/browser separation              | Native issuance from real browser400                                           |
| Logout/cookie cleanup                  | logout204; actual cookie store empty                                           |
| Post-logout rejection                  | me401 and refresh401; durable session revocation                               |

Cookies and raw credentials remained in private memory. The automation context,
backend/frontend, its single UUID-owned user/session/credential/audit records and
exact Redis prefix were closed/removed. Existing manual manifest and all previous
rows were byte-identical after that run. Production HTTPS/Secure-cookie enforcement
was not tested and remains restricted. User-reported manual Postman checks retain
their original provenance; incomplete manual checks are not claimed passed.

## Final guarded Postman fixture cleanup

The owner explicitly authorized cleanup after local acceptance. Verified the ignored
manifest, exact local database/fixture role, six active checksums and ownership
markers before invoking the existing command, without bypassing its safeguards:

```powershell
node scripts/auth-fixture.mjs cleanup
```

Removed only manifest-owned records: User2, Tenant2, Membership2, PasswordCredential2,
Session7, AccessToken10, RefreshToken10, AuditEvent13, Role2, MembershipRole2 and
RolePermission10. Permission rows and migration rows were not deleted. The utility
removed its manifest only after database and marked Redis cleanup succeeded.
In-memory before/after seals proved every unrelated row and all development rows/
migration history unchanged. Both databases retained six active matching migrations.
No relevant manual server was running, so none needed stopping. No acceptance
listeners remain on3000/5173. PostgreSQL and both Redis services remain healthy;
no volumes, unrelated containers, databases or permanent PATH settings changed.

## CI finding and complete intended change review

Historical finding: two identical five-step authentication blocks declared the
same auth_redis ID. The duplicate would also rerun the intentionally one-time
AUTH configuration helper. This was an integration defect not covered by local
application tests. The insertion mechanism is not independently established; no
more specific root cause is claimed. The approved correction now removes exactly
the second identical block. Local workflow validation passes; hosted CI is pending.

Reviewed changed source/configuration, session/authorization transaction composition,
lookup SQL/pinned verifier, unit/real integration fixtures, guarded tools, evidence,
package/lockfile scope and Actions configuration. No source/test/tool/migration/CI
file has a modification timestamp later than the final automated gate checkpoint
(2026-12-01T22:50:46.649Z), and no such file was edited in this finalization. Timestamps
and session continuity are the available cross-run evidence; the old verifier held
its content seals in memory rather than persisting a source hash manifest. The
finalization itself records a fresh implementation digest inventory for later review.
No dependency version changed; package.json adds only test:auth and package-lock
is unchanged. Only migration six is new; all five historical SQL files are unchanged.

## Proposed Git integration (commands not executed)

Recommended commit: **feat(auth): add opaque authentication APIs and tenant-aware sessions**

Recommended PR title: **Add public authentication APIs and secure browser/native sessions**

Proposed PR description:

> Adds native REST authentication and protected GraphQL identity queries using the
> existing opaque sessions, trusted tenant context and restricted PostgreSQL runtime.
> Browser credentials use HttpOnly cookies with exact CSRF/CORS and transport
> separation; distributed Redis admission bounds issuance and preserves fail-closed
> behavior. The separately approved sixth migration provides the pinned indexed
> lookup exception without exposing email columns or granting credential writes.
>
> Local acceptance approved:496 tests/32 suites,85 supplemental HTTP assertions,
> 40 preflight/security assertions and35 real Edge assertions, zero browser failures.
> Both databases retain six migrations and FORCE RLS. Manual fixtures were guardedly
> cleaned; no default account or secrets are included. Production HTTPS, advisory,
> hosting/proxy, password-screening and client coordination gates remain open.
>
> The duplicated CI block is corrected and locally validated. Obtain all three
> Backend CI jobs green before merge. No production deployment or Task2.8 is included.

Expected workflow: **Backend CI**, pull_request trigger, jobs **checks**,
**database**, **redis**. Checks runs protected npm ci, format, lint, types, offline
tests and build. Database runs guarded migrations/runtime/bootstrap/DB suites,
real authentication and rollback-only indexed lookup; Redis runs actual BullMQ
retry/outage/persistence/shutdown acceptance. Hosted execution is still unverified.
Real-browser Playwright is an approved standalone local tool, not installed in CI.

Use the explicit reviewed file list below instead of broad git add. After the CI
fix is approved/applied and its validation passes, inspect, stage and review the
complete diff before creating the commit. Then push only after Git approval and
open a PR to main; wait for all checks and review before merging.

## Final repository audit and complete files to stage after approval

The reviewed change set contains **83 files:38 modified and45 new**. The working
tree is intentionally dirty on feature/authentication-api at7cd0a9e; staging is empty.
Current local-secret values were compared in memory against every changed/new file,
and raw opaque-token patterns were scanned; zero findings. No populated environment
files are tracked. No browser profiles, temporary scripts or Playwright package
exists in the repository; the approved standalone tool remains outside it.
No historical migration or lockfile differs from HEAD. Dependency, override and
engine sections are unchanged; package.json adds test:auth only. Fresh digests for
50 implementation/config/test/tool/migration paths are recorded in the existing
FINAL-AUTOMATED-ACCEPTANCE.json finalization audit for subsequent comparison.

Complete changed-file summary:

| Group                                     | Change                                                                                                              |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| src/modules/auth and auth config          | Thin REST/GraphQL adapters, default-deny guard, validated browser/native transport and login/exchange orchestration |
| Redis infrastructure                      | Private finite admission client, HMAC fixed windows, cap, recovery behavior and tests                               |
| Database infrastructure and migration six | Narrow approved indexed selector, scoped credential locks, pinned verifier, RLS context and real-role tests         |
| Sessions/authorization                    | Same-transaction proof/current checks, revoke composition and persisted expiry clipping                             |
| Shared application boundary               | CORS/proxies/no-store, safe errors/request paths, production/local startup validation                               |
| test and Jest                             | Actual DB/Redis authentication, transport/race/isolation/health regressions and test-only setup                     |
| scripts                                   | Guarded fixture/server, CI auth settings, indexed probes, negative/security/runtime verification                    |
| Docs/evidence/roadmap                     | Local acceptance, browser result, cleanup, restrictions and pending CI/merge; historical failed probes retained     |
| package/workflow                          | test:auth script only; auth CI integration with duplicate block corrected/validated                                 |

The following commands are a proposal only. **The CI fix is complete; do not execute
until Git operations receive approval.** The explicit list includes every reviewed file;
recheck status and update it if the approved correction changes the inventory.

```powershell
git status --short
git diff --check
$task27Files = @(
  '.github/workflows/ci.yml'
  'AGENTS.md'
  'PROJECT_ROADMAP.md'
  'README.md'
  'docs/architecture/API.md'
  'docs/architecture/AUTHENTICATION.md'
  'docs/architecture/AUTHORIZATION.md'
  'docs/architecture/DATABASE.md'
  'docs/architecture/IDENTITY.md'
  'docs/architecture/OVERVIEW.md'
  'docs/architecture/PASSWORDS.md'
  'docs/architecture/REDIS.md'
  'docs/architecture/RLS.md'
  'docs/architecture/SESSIONS.md'
  'docs/development/PROGRESS.md'
  'docs/development/TASK-2.7-ACCEPTANCE.json'
  'docs/development/TASK-2.7-APPLIED-LOOKUP-REGRESSION.json'
  'docs/development/TASK-2.7-AUTH-MEASUREMENTS.json'
  'docs/development/TASK-2.7-CREDENTIAL-CANDIDATE.sql'
  'docs/development/TASK-2.7-CREDENTIAL-PROBE.json'
  'docs/development/TASK-2.7-FINAL-AUTOMATED-ACCEPTANCE.json'
  'docs/development/TASK-2.7-FINAL-AUTOMATED-CATALOG.json'
  'docs/development/TASK-2.7-FINAL-AUTOMATED-PREFLIGHT-ATTEMPT.json'
  'docs/development/TASK-2.7-FINAL-AUTOMATED-QUALITY-GATE.json'
  'docs/development/TASK-2.7-FINAL-AUTOMATED-REPORT.md'
  'docs/development/TASK-2.7-INDEXED-CREDENTIAL-CANDIDATE.sql'
  'docs/development/TASK-2.7-INDEXED-CREDENTIAL-PROBE.json'
  'docs/development/TASK-2.7-LOOKUP-EXCEPTION-DESIGN.md'
  'docs/development/TASK-2.7-MANUAL-TOOL-SMOKE.json'
  'docs/development/TASK-2.7-PRE-DEVELOPMENT.json'
  'docs/development/TASK-2.7-REPORT.md'
  'docs/development/TASK-2.7-RESUME-PREFLIGHT.json'
  'docs/development/TASK-2.7-VERIFICATION.json'
  'docs/development/TESTING.md'
  'jest.auth.config.mjs'
  'package.json'
  'prisma/migrations/20261127220000_authentication_credential_access/migration.sql'
  'scripts/auth-ci-prepare.mjs'
  'scripts/auth-credential-probe.mjs'
  'scripts/auth-fixture.mjs'
  'scripts/auth-indexed-credential-probe.mjs'
  'scripts/auth-security-verify.mjs'
  'scripts/auth-test-server.mjs'
  'scripts/database-negative-check.mjs'
  'scripts/runtime-smoke.mjs'
  'src/app.module.ts'
  'src/common/filters/http-exception.filter.ts'
  'src/common/http/request-metadata.ts'
  'src/common/http/safe-request-path.ts'
  'src/config/auth.config.spec.ts'
  'src/config/auth.config.ts'
  'src/config/environment.spec.ts'
  'src/config/environment.ts'
  'src/config/setup-application.ts'
  'src/infrastructure/database/auth-lookup-contract.ts'
  'src/infrastructure/database/auth-lookup-manifest.ts'
  'src/infrastructure/database/database-context.ts'
  'src/infrastructure/database/runtime-identity.ts'
  'src/infrastructure/graphql/graphql-errors.ts'
  'src/infrastructure/graphql/graphql.config.ts'
  'src/infrastructure/redis/auth-rate.service.spec.ts'
  'src/infrastructure/redis/auth-rate.service.ts'
  'src/main.ts'
  'src/modules/auth/auth-transport.service.spec.ts'
  'src/modules/auth/auth-transport.service.ts'
  'src/modules/auth/auth.controller.ts'
  'src/modules/auth/auth.guard.ts'
  'src/modules/auth/auth.module.ts'
  'src/modules/auth/auth.resolver.ts'
  'src/modules/auth/auth.service.ts'
  'src/modules/authorization/authorization.service.ts'
  'src/modules/sessions/sessions.service.ts'
  'test/auth-lookup.database-spec.ts'
  'test/authentication.auth-spec.ts'
  'test/database.database-spec.ts'
  'test/graphql.e2e-spec.ts'
  'test/health.e2e-spec.ts'
  'test/identity.database-spec.ts'
  'test/queues.redis-spec.ts'
  'test/rls.database-spec.ts'
  'test/setup-auth-env.ts'
  'test/setup-env.ts'
  'test/setup-redis-env.ts'
)
git add -- $task27Files
git diff --cached --stat
git diff --cached --check
git diff --cached
git commit -m "feat(auth): add opaque authentication APIs and tenant-aware sessions"
git push --set-upstream origin feature/authentication-api
```

After an approved commit/push, create the PR with the exact description above.
For gh, write only that PR description to a new temporary body file (never a
secret-bearing collection), then run:

```powershell
$prBody = Join-Path $env:TEMP 'hanoflow-task27-pr.md'
if (Test-Path -LiteralPath $prBody) { throw 'Choose a new temporary PR body path' }
$description = @'
Adds native REST authentication and protected GraphQL identity queries on existing opaque sessions and restricted PostgreSQL. Browser cookies, CSRF/CORS, tenant preconditions and bounded distributed Redis admission protect login and credential exchanges. The approved sixth migration pins the selective indexed lookup capability without email-column or credential-write grants.

Local acceptance approved: 496 tests across 32 suites; 85 supplemental HTTP, 40 preflight/security and 35 real Edge assertions (zero browser failures). Both databases retain six migrations and FORCE RLS. Manual fixtures are cleaned. Production HTTPS, dependency advisory, hosting/proxy, password-screening and client coordination restrictions remain.

The approved duplicate CI correction is complete and locally validated. Obtain all Backend CI jobs green before merge. No production deployment or Task 2.8 is included.
'@
[IO.File]::WriteAllText($prBody, $description)
gh pr create --base main --head feature/authentication-api --title "Add public authentication APIs and secure browser/native sessions" --body-file $prBody
gh pr checks --watch
```

No merge command is proposed before passing CI and explicit merge approval.

## Approved final CI correction — 2026-12-02

The duplicated authentication CI block was corrected with owner approval on
2026-12-02. Both five-step blocks were byte-for-byte and structurally identical;
only the second block (12 lines) was removed. Backend CI still has checks,
database and redis jobs. Database steps changed20→15; total steps34→29; one
unique auth_redis step remains. No application, test, migration, dependency or
lockfile changed, and no test/security capability was removed.

Validation passed with existing PyYAML6.0.3 duplicate-key-aware loading (including
a duplicate-key negative control and YAML1.2-style on handling), jsonschema4.25.1
against the GitHub workflow SchemaStore schema, unique step IDs, job/service/step
references, preserved commands/order and exact equality to the original workflow
minus its second block. actionlint was not installed/available; nothing was installed.
The existing ci-only-password literal is a deliberately public ephemeral CI
bootstrap placeholder, unchanged by this correction; no real or new secret was added.

The locally identified CI blocker is resolved. Task2.7 remains implemented and
locally accepted, pending GitHub Actions and merge. Hosted CI has not run; only
passing hosted checks and owner approval can authorize merge. Existing production
advisory, HTTPS/Secure-cookie, hosting/proxy, password-screening, client-coordination
and operational restrictions remain. No Git writes/deployment or Task2.8.

| Item                                | Before                           | After           |
| ----------------------------------- | -------------------------------- | --------------- |
| Jobs                                | checks, database, redis          | unchanged       |
| Authentication blocks               | 2 identical copies               | 1 original copy |
| auth_redis step IDs                 | 2                                | 1               |
| Database job steps                  | 20                               | 15              |
| Total workflow steps                | 34                               | 29              |
| PostgreSQL service/health/env/ports | Existing isolated test setup     | unchanged       |
| Permissions/timeouts/Node/install   | Existing protected configuration | unchanged       |

Validation commands executed (no repository dependency installation):

```powershell
python .env.task27-ci-validate.py
node .env.task27-ci-docs.mjs
npm run format:check
git diff --check
```

Temporary validators were removed after recording their sanitized results in the
existing FINAL-AUTOMATED-ACCEPTANCE.json ciCorrection object. The validator first
asserted equality of the two blocks, then validated YAML and the SchemaStore
workflow schema before writing; it asserted the corrected text equals the original
minus only the second block and compared the entire parsed workflow to that exact
expected deletion. All job/service metadata, remaining steps and references matched.
No `needs` dependencies exist; no new dependency was introduced.
Schema: https://json.schemastore.org/github-workflow.json

Existing local acceptance remains496 tests/32 suites,85 HTTP,40 preflight/security
and35 browser assertions. Application tests were not repeated for an exact deletion
of redundant workflow steps and documentation-only changes. Source digests from
the preceding finalization prove all application/test/tool/migration/package
files unchanged; only the workflow digest differs by this authorized correction.
No remaining local merge blocker was found. Ready for approved Git integration;
GitHub CI and explicit merge approval remain required.
