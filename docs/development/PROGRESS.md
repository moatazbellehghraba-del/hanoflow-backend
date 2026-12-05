# Development progress

## Task 2.8.4B creation receipt persistence — 2026-12-05

The owner approved immutable self-service receipts, a future configurable
default quota of three, and retention through company closure, suspension,
owner transfer and membership removal. Historical companies without receipts
and controlled onboarding remain outside the quota. Retention and erasure
require review before production. This slice implements persistence only.

Migration `20261205120000_self_service_company_creation` has SHA-256
`03a616ec6958d4d78c8c9965a344520a4f31323447e82dc4289c336ec432b7dc`.
The four-column table has restricted User and Tenant references, unique
tenant and attempt identifiers, a creator B-tree and an INSERT-statement
timestamp. ENABLE and FORCE RLS apply with zero production policies or grants.
The guarded fixture receives SELECT and column INSERT on the three IDs.
The runtime verifier pins the schema, ACLs, policies and invoker trigger.
Fault injection rejected 44 unsafe configurations and ten receipt statements
under forged runtime and bootstrap contexts. Two rollback-only administrator
operations proved the trigger rejected UPDATE and DELETE independently of
fixture ACLs. Fixture development CONNECT and three ledger UPDATE attempts
were denied.

Fresh preparation applied migrations 1–4 as administrator and 5–8 as
restricted migrator. All eight ledger rows finished with matching hashes and
redeploy was a no-op. The representative seven-to-eight upgrade preserved
all thirteen previous table snapshots, including the synthetic owner
workspace and invitation. It created no historical receipts. Both paths
matched schema dumps, owner, role and ACL evidence. Concurrent initialization,
nonempty targets, unexpected roles and credential files were refused. A
failure on the second database left the first four migrations and both
partial-state retries were refused.

**567 tests passed in 35 suites.** Offline and HTTP 275, real PostgreSQL 251,
authentication 30, Redis 11. All 20 receipt tests also passed on the upgrade
path. The 12 applied indexed credential cases passed and rolled back.
Prisma validation, generation and schema diff, lint, typecheck, production
build, formatting and Git whitespace checks passed. An initial GraphQL
setup timeout cleared on retry with the original timeout.

The local run used Windows Node 24.22.3 with PostgreSQL 18 and Redis on
isolated alternate loopback ports 15434 and 16381. Scratch copies adapted
port and Redis project literals. The cached Node and Prisma tooling was
Windows-only and a Linux runner image was unavailable locally. Hosted
Linux CI on 2.8.4B remains pending. All task-owned containers, networks,
the Redis test volume and scratch files were removed. The existing
services retained their IDs, start times, mounts and healthy states.

Task 2.8.4A is approved. After source review of the migration, verifier and
receipt tests, the owner locally accepted the implemented and verified
Task 2.8.4B. Hosted Linux CI and merge remain pending. Production
provisioning and receipt access remain unauthorized.

The creator-index case demonstrates usability with sequential scans disabled.
It provides no production performance measurement. The identifier-update
cases exercise the existing immutability protection, and the migration
explicitly declares ON UPDATE RESTRICT. The verifier evidence covers the
specified catalog checks and injected faults.

Task 2.8.4C has not started and requires separate approval for test-only
orchestration and quota enforcement. The lock order, receipt reconciliation,
configuration bound, atomic rollback and proof isolation review conditions
are recorded in the architecture.
[Receipt architecture and next review](../architecture/ONBOARDING.md#task-284b-persistence-boundary)

## Task 2.8.4A self-service design — 2026-12-05

Verified the clean, synchronized `feature/tenant-onboarding` checkpoint
`290c707`, following implementation `a8978ec`. PR #7 is open and unmerged.
Hosted run 47392069001 passed checks, database and redis on that revision.
The retained local baseline is 547 tests across 34 suites. All seven migration
checksums matched. The earlier Windows scratch run remains separate evidence.
[PR #7](https://github.com/moatazbellehghraba-del/hanoflow-backend/pull/7) · [Checkpoint CI](https://github.com/moatazbellehghraba-del/hanoflow-backend/actions/runs/47392069001)

Designed a dedicated immutable creator receipt, user-serialized quota, and
proof-bound self-service completion using the test-only provisioning core.
Owner review is pending on counted closures, historical attribution and
retention. Task 2.8.4B and production capabilities await approval.
[Self-service design](../architecture/ONBOARDING.md#task-284a-self-service-security-and-persistence-design)

## Task 2.8.3B test-only transaction core — 2026-12-04

Implemented pending creation and first-owner activation in the caller-owned
transaction. The synthetic proof issuer lives under `test/`, binds exact
operation, actor, owner, tenant, normalized creation input, correlation and
lifetime, and issues proofs only for run-owned IDs. The core checks the
transaction's actual fixture database and role. Production Nest cannot resolve
it. No production role, ACL, policy, SQL function or invitation capability
was added. The existing standalone catalog bootstrap passed its creation,
idempotency, active-match and drift checks.

The owner locally accepted Task 2.8.3B based on **547 passing tests across
34 suites.** Offline and HTTP 275, real PostgreSQL
231, authentication 30, Redis 11. All 25 provisioning cases also passed on
the upgraded database. The verifier rejected 32 privilege and catalog faults
and six forged-context writes under runtime and bootstrap. The indexed
credential probe passed all 12 selective cases and verified restoration.
Prisma validation and generation, production build, lint, and typecheck
passed.

Fresh preparation ran the four pinned administrator migrations followed by
restricted migrations 5–7 and a no-op redeploy. The six-to-seven upgrade
preserved the synthetic owner workspace and all twelve preexisting table
snapshots. Both paths matched all seven checksums, had thirteen ENABLE/FORCE
RLS tables and had no Prisma schema drift. The schema dumps, role attributes
and database ACLs matched across paths. Interrupted initialization rejected
unexpected roles, files and an occupied target. A deliberately failed second
database left only the first four migrations and refused both retry paths.

The local run used Windows Node 24.22.3 and owned PostgreSQL 18 and Redis
containers on alternate loopback ports. Scratch copies changed only test
endpoint and Compose project literals. The Linux image downloads stalled.
The default-port Linux workflow on the new changes remains pending in hosted
CI. The prior green run applies to checkpoint `3a95c98`.

Removed the three PostgreSQL clusters, private runner, Redis container and
volume, networks and scratch files. The original PostgreSQL and Redis
containers kept their IDs, start times, mounts and healthy states. The
workspace dependency directory and all seven SQL migration files were
preserved.

Task 2.8.4 should review the self-service intent and proof boundary, durable
creator attribution and user-serialized quota before implementing its
foundation. Public registration and production provisioning remain gated.

## Task 2.8.3B starting checkpoint — 2026-12-04

The working tree was clean on `feature/tenant-onboarding` at `3a95c98`.
GitHub confirmed PR #7 open, unmerged and conflict-free with all three jobs
passing on the exact checkpoint in run 47367246884. The baseline is
521 locally accepted tests in 33 suites and seven matching migration
checksums.
[PR #7](https://github.com/moatazbellehghraba-del/hanoflow-backend/pull/7) · [Checkpoint CI](https://github.com/moatazbellehghraba-del/hanoflow-backend/actions/runs/47367246884)

## Task 2.8.3A provisioning capability design — 2026-12-02

The owner locally accepted Task 2.8.2 at 521 tests across 33 suites. Hosted
CI and merge remain pending. Task 2.8.3A records the proposed statement,
proof, RLS and transaction boundaries for pending creation and first-owner
activation. The recommended 2.8.3B slice exercises both operations through
the existing isolated fixture identity and grants no production capability.
The owner approved the design for strictly test-only implementation on
2026-12-02. Preserve proof isolation and exact binding, actual fixture
database and login verification, production module isolation and existing
role-provisioning behavior. Production capability approval remains open.
Task 2.8.3B awaits a separate instruction to start.
[Capability design](../architecture/ONBOARDING.md#task-283a-secure-provisioning-capability)

## Task 2.8.2 invitation persistence — 2026-12-02

Implemented and locally verified on `feature/tenant-onboarding` at base
`e81956b`. Task 2.8.1 architecture is approved. Migration
`20261202140000_tenant_invitation_foundation` has SHA-256
`cdd7a69e5c4d2a06061ef52e7fca0269f54173aa833f33e45a8ba3f5a6b6e3e5`.
The migration adds one migrator-owned ENABLE/FORCE RLS table with no
runtime or bootstrap privileges. The guarded fixture grants SELECT, INSERT
and UPDATE on the exact test database. The runtime verifier pins the new
ownership, policy, privilege and lifecycle-trigger expectations and rejects
unexpected access. All six historical SQL files retain their checksums.

The exact CI bootstrap deployed migrations 1–4 as the administrator and
5–7 as the restricted migrator on a fresh PostgreSQL 18.7 cluster. All seven
ledger rows were finished and checksum-matched. Redeployment was a no-op.
A separate representative six-migration database upgraded as the same
restricted role. Its synthetic owner workspace and all twelve prior
table snapshots were identical after the upgrade. Before fixture
provisioning the new table had zero policies. Prisma schema diff detected no
drift on either path. A third cluster confirmed refusal of unexpected
roles, credential files, nonempty targets and partial-state retries after the
second database failed during preparation.

**521 tests passed in 33 suites.** This includes 274 offline/HTTP, 206 real
PostgreSQL, 30 authentication and 11 Redis tests. The 24 new invitation
tests also passed on the upgrade path. The privilege verifier rejected 26
injected faults and the administrator login. The applied indexed login probe
passed all 12 selective cases and verified rollback. Prisma validation and
generation, production build, lint, typecheck, formatting and whitespace
checks passed. Verification used an isolated Linux runner and a marked
Redis service on its private loopback. The local Redis lifecycle harness
adapted only its private container namespace and retained real outage and
restart checks. Hosted CI and merge remain pending for Task 2.8.2.

Removed the disposable runner, three PostgreSQL clusters, marked Redis
container and volume, network, Node image and scratch files. The existing
PostgreSQL and both Redis services retained their container IDs, start times,
mounts and healthy states. The lockfile install was limited to the approved
disposable runner.

The `INITIAL_OWNER` enum value and pending uniqueness index are present.
Production rows of that kind are blocked until Task 2.11 supplies a typed,
auditable platform issuer. The next review is the exact least-privilege
provisioning and activation matrix for Task 2.8.3. No onboarding endpoint,
credential exchange, delivery or privileged onboarding capability is exposed.
[Onboarding architecture and implementation boundary](../architecture/ONBOARDING.md)

## Task 2.8.1 onboarding architecture — 2026-12-02

Verified `feature/tenant-onboarding` started clean at `e81956b`, matching
local and live main. PR #6 merged both authentication and the fresh CI bootstrap
correction after successful `checks`, `database` and `redis` jobs on `a185010`.
The final recorded baseline is 497 tests across 32 suites.
[PR #6](https://github.com/moatazbellehghraba-del/hanoflow-backend/pull/6) · [Backend CI run](https://github.com/moatazbellehghraba-del/hanoflow-backend/actions/runs/46887571853)

The proposed architecture covers company registration, controlled initial owners,
tenant invitations, scoped persistence, transaction ordering and both database
acceptance paths. Live registration depends on Tasks 2.9 and 2.10. Platform
onboarding depends on Task 2.11. The next gate is owner approval of the proposal
and the exact scope for 2.8.2. The checkpoints below retain their historical
status.
[Architecture proposal](../architecture/ONBOARDING.md)

## Task 2.7 fresh CI bootstrap correction — 2026-12-02

The CI administrator now deploys the four pinned historical migrations to both
fresh CI databases before the test ownership transition. The restricted
migrator deploys migrations 5–6. This resolves the locally reproduced 42501
at migration 1. All six test ledger checksums matched and redeployment was
a no-op. The twelve FORCE RLS tables, effective role privileges, guarded
fixture connections and runtime verifier passed. Partial initialization
refused automatic re-entry in both the original and a clean workspace.

Fresh rerun: **497 tests in 32 suites passed**, including one new regression
for migrator privileges and ownership. The indexed probe passed all 12 cases.
Task 2.7 remains implemented and locally accepted. The owner will update PR #6
and review the hosted checks before merge. Production restrictions continue.
See the [correction and verification report](TASK-2.7-HOSTED-CI-INVESTIGATION.md).

## Task 2.7 hosted CI migration investigation — 2026-12-02

PR6 remains open/unmerged on feature/authentication-api at b73ff28; live remote
main and local main remain7cd0a9e. Hosted checks/redis passed; database failed.
A separate disposable PostgreSQL18.7 reproduction confirmed migration1 line5,
CREATE SCHEMA IF NOT EXISTS public, fails42501 (permission denied for database
hanoflow_test) under migrator despite ownership/CREATE of public. The logged25P02
is secondary. Local acceptance used databases whose original migrations1–4
preceded restricted-role hardening; hosted CI incorrectly reverses that order.

An independent fresh-cluster control applied unchanged1–4 with existing controlled
administration, then existing hardening, then5–6 as restricted migrator: all six
checksums matched,12 FORCE-RLS tables, no new/broader privilege grant. Proposed
correction is CI-only staged bootstrap in database-ci-prepare.mjs, pending approval;
no implementation, historical migration or security workaround was applied.
All owned containers/volumes/networks/private credentials were cleaned; original
infrastructure and source files unchanged. Local acceptance remains recorded;
hosted bootstrap/merge remains blocked. No Git writes or Task2.8.
See [full investigation](TASK-2.7-HOSTED-CI-INVESTIGATION.md).

## Task 2.7 approved CI correction — 2026-12-02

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

Earlier checkpoints below describe their historical state.

## Task 2.7 locally accepted; cleanup and merge preparation — 2026-12-02

Task 2.7 is implemented and locally accepted by the owner on 2026-12-02.
GitHub CI and merge remain pending; Task 2.8 is next planned and has not started.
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
blocker is resolved; GitHub CI and merge remain pending. Production advisory
GHSA-7mx3-vvmw-hjmv, hosting/TLS/proxy, Secure-cookie verification, compromised-
password screening, client coordination and operational restrictions remain.

See [final acceptance and merge preparation](TASK-2.7-FINAL-AUTOMATED-REPORT.md).
No source, dependency, historical migration, staging, commit, push, merge or deploy
change was made. Earlier checkpoints below are historical and superseded.

## Task 2.7 final automated acceptance — 2026-12-02

Verification only; no production/test assertion, migration, dependency or roadmap
status changed. Fresh full gate: offline274/23 (64.674s), PostgreSQL181/7 (57.084s),
Redis11/1 (72.574s), auth30/1 (53.789s):496 tests/32 suites passed. Formatting,
lint, typecheck, build, actual runtime negative/bootstrap/compiled smoke, both
schema diffs and six-active-migration histories passed. A temporary independent
verifier passed85 real HTTP plus40 preflight/security assertions covering remaining
tenant/context, multiple-session revoke/logout-all/replay isolation, selected
GraphQL identity and full browser-cookie HTTP lifecycle. Two verifier setup
mistakes (historical rollback counting and Node fetch browser metadata) were
reproduced/corrected only in temporary tooling; no product defect/fix was involved.

All nine run-owned accounts/records and Redis prefix were cleaned; preexisting
manual manifest and every existing row remained byte-identical. The founder
approved temporary port3000 server stop/restart; guarded manual server restored
with healthy readiness. Existing infrastructure IDs/volumes/bindings preserved.
Real-browser enforcement remains unverified: browser bridge unavailable and desktop
app approval timed out. Minimal remaining browser procedure and exact evidence:
[TASK-2.7-FINAL-AUTOMATED-REPORT.md](TASK-2.7-FINAL-AUTOMATED-REPORT.md).
Ready for final review with browser signoff still outstanding; production advisory
and release restrictions remain. No Git mutation/deploy/Task2.8; await approval.

## Task 2.7 implementation complete — awaiting review, 2026-12-01

The interrupted approved implementation was resumed in place on
feature/authentication-api, HEAD7cd0a9e. AuthModule, nine REST handlers, protected
GraphQL identity/membership queries, browser/native transport, CSRF/CORS, default
authentication guards, audit composition, distributed Redis admission, guarded
manual fixtures/server, CI integration and documentation are complete. Login
performs Argon2 outside locks and revalidates exact credentials/current eligibility
inside the session/audit transaction. Selection requires both current credentials,
preserves idle/absolute expiry and retains strict replay revocation priority.
Native login/refresh reject unexpected bearer credentials without consuming refresh.

All420 original test intents were preserved. Complete gate: offline274/23 suites
(15.876s), PostgreSQL181/7 (44.290s), Redis11/1 (67.762s), auth29/1 (45.090s).
After the final issuer contract check, auth was rerun:30/1 (55.209s).
Final aggregate496 tests/32 suites. Prisma validation/generation, typecheck, lint,
build and formatting passed; twenty verifier negative cases, controlled bootstrap,
rollback-only applied lookup regression and compiled runtime/manual-tool smoke
passed. CI has been updated but not executed on GitHub; real browser/TLS acceptance
instructions are provided, not claimed completed.

Only after complete test acceptance and independent development revalidation was
20261127220000_authentication_credential_access applied to development. Both local
databases now have six applied migrations. All original checksums/records and all
twelve ENABLE/FORCE RLS tables remain intact. The only runtime-executable SECURITY
DEFINER is the approved pinned find_login_user_id(text). Effective roles/grants,
actual runtime identities, fixture denial of development CONNECT, healthy loopback
infrastructure and unchanged volumes were verified. The indexed test probe used
20,000 credential rows, selective canonical-email index conditions and independent
rollback restoration. No reset, migration rewrite, dependency change or privileged
runtime fallback occurred.

Full contracts, commands, measurements, recovery details and limitations:
[TASK-2.7-REPORT.md](TASK-2.7-REPORT.md) and
[AUTHENTICATION.md](../architecture/AUTHENTICATION.md). Machine evidence includes
TASK-2.7-ACCEPTANCE.json, TASK-2.7-APPLIED-LOOKUP-REGRESSION.json,
TASK-2.7-PRE-DEVELOPMENT.json and TASK-2.7-VERIFICATION.json.
No staging, commit, push, merge or deployment. No Task2.8. Next step is owner review;
production hosting/TLS/proxy, advisory, password-screening and client coordination
restrictions remain. The recovery and blocked notes below are historical and
superseded by this completed implementation checkpoint.

## Task 2.7 recovery checkpoint — 2026-12-01

Resumed the interrupted, already authorized implementation on
feature/authentication-api at 7cd0a9e. Existing uncommitted changes were preserved.
Portable Node24.22.3/npm11.19.1, all three healthy Docker services and both Redis
PINGs/test marker were independently verified. Development retains five migrations;
test retains the accepted sixth, 20261127220000_authentication_credential_access.
All applied file checksums and original records match. Development's complete
security catalog/effective runtime privileges match Task2.6. Historical test security
objects are unchanged except the approved sixth-migration additions; actual test
runtime passes the source-pinned verifier. Sanitized recovered catalogs are in
TASK-2.7-RESUME-PREFLIGHT.json. No migration was applied during recovery.

Recovered lookup probe, sixth migration, expiry correction and thirteen real
credential-security tests remain present. AuthModule, REST/GraphQL transports,
guards and Redis limiter are partial implementation, not acceptance-complete.
Recovered defects include an invalid main.ts HTTP-server type argument, missing
AUTH_* runtime settings, outdated progress/report text and a legacy negative-test
adapter that rejects parameterized verifier queries. Fixing/integrating these and
completing authentication tests, fixture tooling, CI and documentation remain.
Prior reported test results are historical until fresh regression runs finish.
The runtime configuration write did not complete before interruption.

Development migration remains deferred until complete acceptance. No dependency
installation/version change, reset, staging, commit, push, merge, deployment or
Task2.8. The older blocked section below records the superseded pre-exception gate.

## Task 2.7B credential-access gate — blocked

Task2.7 implementation authorization and refinements were read. Reverified clean
feature/authentication-api at merged baseline7cd0a9e, healthy infrastructure, both
database identities, five checksums, schema, existing records, actual runtime,
roles/ownership/memberships/grants/policies and dependency consistency.
Fresh baseline: 241 offline/20 suites/34.620s, 168 PostgreSQL/6 suites/36.326s,
11 Redis/1 suite/74.596s — all420 tests passed.

A rollback-only guarded test with20,000 owned rows proves the approved hidden-column
predicate, credential locks and immutable identifier work, but the initial Prisma
lookup walks the full User primary-key index. Matching cases filter19,999 rows;
missing cases filter20,000. LIMIT1 and explicit auth-mode alternatives do not fix
the full scan. This fails the mandatory indexed/bounded lookup acceptance condition.

Stopped before public API/session/rate-limit implementation. Candidate SQL is
outside prisma/migrations and was not applied; all temporary DDL/grants/fixtures
were rolled back and baseline restoration verified. No committed security, data,
credential, dependency, application-source or existing-migration change occurred.
See [blocked report](TASK-2.7-REPORT.md), [actual plans](TASK-2.7-CREDENTIAL-PROBE.json)
and [proposed narrow exception](TASK-2.7-LOOKUP-EXCEPTION-DESIGN.md). A single reviewed
SECURITY DEFINER ID-selector exception is proposed, not implemented or assumed
approved. Next: owner decision; do not proceed without resolving this gate.
No staging, commit, push, merge, deployment or Task2.8.

## Task 2.6 complete — 2026-11-27

Implemented approved five-role separation, scoped ignored credential files, actual
runtime privilege verification, twelve-table ENABLE/FORCE RLS, explicit transaction
contexts, immutable User/Tenant IDs, isolated fixture/bootstrap paths and fifth
migration. Owner-approved early PUBLIC CONNECT revocation was verified before
fixture creation; all other development changes followed full test acceptance.

Final: 420 passing tests across 27 suites — 241 offline/20 suites/10.524s;
168 real PostgreSQL/6 suites/19.704s; 11 real Redis/1 suite/60.041s. All original 388
tests retain their intent. Six rolled-back actual-runtime table/column privilege
fault cases and owner rejection passed; controlled bootstrap and three compiled
healthy/outage/unsafe-identity cases passed. Compiled normal runtime is
hanoflow_runtime, with privileged environment variables absent. Healthy REST/
readiness/GraphQL200/200/200; unavailable database200/503/200; unsafe identity rejects
startup. Actual same-PID context cleanup and simultaneous two-backend tenant
isolation pass. Pool/timeouts and dependencies/overrides are unchanged.

Both databases: five active migrations, no Prisma diff, twelve forced RLS tables;
28 application/bootstrap policies, plus twelve fixture policies only in test.
Original four migration files/checksums and all records preserved: Permission5,
all other application tables0. The initial test-only fifth migration attempt rolled
back before objects were created; exact helper schema provisioning and recorded
Prisma rollback resolution avoided granting migrator database CREATE. Applied
migrations were not rewritten. Details and recovery are documented in the report.

Prisma format/validate/generate/status/diff, policy/role/grant/constraint inspection,
typecheck, ESLint, Prettier, build, dependency tree and git diff checks passed.
Three infrastructure services healthy, original ports/volumes preserved. CI updated
but GitHub Actions was not run; production restrictions remain. No staging, commit,
push, merge, deployment or Task2.7. Next: owner review and separate next-task approval.

See [full report](TASK-2.6-REPORT.md), [actual catalog evidence](TASK-2.6-VERIFICATION.json)
and [architecture/operations](../architecture/RLS.md).

## Historical Task 2.6 implementation preflight — 2026-11-27 (resolved)

Implementation was blocked on a security sequencing decision, not infrastructure.
All mandatory infrastructure, database/schema/history/data/role checks passed;
388 baseline tests passed across 26 suites (offline 46.216s, PostgreSQL 18.562s,
Redis 82.847s), and dependency-tree consistency passed.
Development currently grants CONNECT through PUBLIC. Enabling the approved fixture
login before test acceptance would let it connect to development; revoking its
individual CONNECT does not override PUBLIC. The approved sequence forbids changing
development ACLs before acceptance. See
[the focused review](../architecture/RLS-IMPLEMENTATION-REVIEW.md) for the exact
recommended single-privilege ordering exception and alternate NOLOGIN staging path.
No roles, credentials, privileges, environment files, source or migrations changed.
The owner approved the exact early PUBLIC CONNECT revocation; both targets have
subsequently received the fifth migration after restricted test acceptance.
No Task 2.7, staging, commit, push, merge or deployment.

Updated: 2026-11-27 (Africa/Lagos).

## Current phase

Phase 2: identity, sessions, internal RBAC, trusted tenant context and restricted-role RLS through Task 2.6.
Not production-ready; existing deployment restrictions remain in force.

## Current task

Task2.6 is merged. Task2.7B is blocked at credential-lookup query-plan acceptance;
no public authentication endpoints are implemented. All420 baseline tests pass.
Production deployment remains blocked; Task2.8 has not started.

## Completed tasks

- Inspected an empty workspace and initialized a standalone npm/NestJS 12 backend.
- Added strict TypeScript, ESLint, Prettier, validated environment configuration, /api/v1 URI versioning, global DTO validation, safe API errors, JSON logging and shutdown hooks.
- Added only AppModule and HealthModule; GET /api/v1/health returns application liveness only.
- Added Jest environment and HTTP integration tests, architecture documentation, permanent AGENTS.md instructions and pull-request CI.
- Initialized local Git; no commit, remote, push or deployment.
- Corrected the backend repository location in Task 1.1.2 without losing files or Git metadata.
- Implemented Task 1.2 database infrastructure, readiness, developer scripts, separate real database tests and database CI configuration; see the detailed verification record below.
- Completed Task 1.2.1 on 2026-11-25: verified the portable Node/npm runtime, dedicated Docker PostgreSQL on host port 5434, isolated test database, real Prisma connectivity, readiness outage/recovery and all required quality gates.
- Completed Task 1.3: compatible code-first GraphQL/Apollo infrastructure, shared health logic, transport-aware validation/errors, request correlation/logging, request bounds, production policy, automated tests and live verification.

## Pending tasks

- Owner review of Task 2.6; separate authorization for the next task. Public authentication flows/transports/guards, compromised-password screening, resource policies, onboarding and global lifecycle integration remain future work.
- Resolve the existing GraphQL Tools production advisory through a reviewed compatible dependency change before deployment; retain all existing exposure restrictions.

## Technical decisions

- Node 24 LTS (24.15+), npm 10.9+, NestJS 12 ESM and TypeScript 6.
- Jest and ESLint replace scaffold defaults; optional telemetry/agent bundles were removed.
- Built-in JSON ConsoleLogger avoids an additional logging dependency.
- class-validator/class-transformer validate environment and request DTOs.
- Config defaults enable local boot without external services; environment values are validated at startup.
- API errors redact server details and omit query strings; non-API paths are handled by the HTTP adapter.

## Historical Task 1.1 verification

- npm install and clean npm ci: passed.
- ESLint, tsc --noEmit and nest build: passed using Node 24.22.3.
- Jest: 2 suites, 17 tests passed (environment validation, liveness, URI routing, DTO validation, safe errors).
- Compiled production application startup: passed; live GET /api/v1/health returned HTTP 200 with { "status": "ok" } on an isolated available port. JSON startup logs verified. Smoke process stopped afterward.
- Formatting check: passed.
- HTTP test teardown closes the application; shutdown hooks enabled. Native OS signal handling was not separately exercised on Windows.
- Git initialized locally; CI workflow created but not run on GitHub.

## Known issues

- Local port 3000 was already serving another application; live verification used an available isolated port without stopping the existing service. Set PORT to a free port for local development.

- The earlier Docker startup and database authentication blockers are resolved for HanoFlow: its dedicated container uses port 5434. Existing PostgreSQL services on 5432 and 5433 remain untouched.
- System Node 22.17 remains intentionally installed. Each independent Windows shell must activate the portable C:\dev-tools\node24 runtime through process-local PATH; no permanent PATH changes were made.
- Current npm audit reports 18 moderate development findings and one existing high production finding in @graphql-tools/utils (GHSA-7mx3-vvmw-hjmv), confirmed during Tasks 1.4.2/1.4.3. Earlier Task 1.3 advisory descriptions below are historical. No forced fix, downgrade or new override was applied. The unauthenticated foundation is not production-secure.
- Jest ESM uses Node experimental VM modules and emits its standard experimental warning.

## Next recommended task

Review Task 1.4.4 and Phase 1 closure. Agree and explicitly approve any Phase 2 scope before implementation. Production advisory remediation remains required before deployment.

## Task 1.1.2 - Backend folder correction (2026-11-23)

- Inspected every parent entry, including hidden files. The destination did not exist; no unrelated files or projects were present. Git tracked no files and had no commits or remotes.
- Kept the main project directory unchanged at `D:\HANO LINK PROJECTSSSSS\HanoFlow or HanoShip` and moved all 23 backend entries into its dedicated `hanoflow-backend` directory.
- Preserved the existing `.git` directory, source, tests, documentation, CI, hidden configuration, `.env.example`, lockfile, dependencies, build output and TypeScript build metadata. No `.env` file existed in the inspected parent.
- Verified SHA256 hashes and the file count for all 22,635 moved files before documentation updates and build verification; all contents matched.
- Confirmed `package.json`, `src/main.ts` and `AGENTS.md` exist in the backend. Git now resolves its root to `hanoflow-backend`; the parent is not a Git repository and contains only that backend directory. No nested backend or frontend project was created.
- From the relocated backend, using existing Node 24.22.3 and dependencies: npm run lint, npm run typecheck, npm test (2 suites, 17 tests), npm run build and npm run format:check passed.
- The normal sandbox launcher failed, so authorized operations used elevated execution. Git ownership checks required a command-scoped safe.directory exception; no global Git settings were changed. No file locks, collisions or content mismatches occurred.
- No dependencies were installed, backend business logic changed, repository initialized, commits created or code pushed. Existing Jest ESM experimental warnings remain.
- Next: review the folder correction and run future backend commands from `hanoflow-backend`. Task 1.2 has not started.

## Task 1.2 - PostgreSQL and Prisma infrastructure (2026-11-23)

### Implementation and files

- Added compose.yaml with PostgreSQL 18, required environment-supplied initialization settings, a project-scoped persistent volume mounted at /var/lib/postgresql, a pg_isready health check and a loopback-only host binding.
- Added prisma.config.ts, prisma/schema.prisma and prisma/migrations/migration_lock.toml. The model-free schema generates an ignored ESM client under src/generated/prisma. The URL is configured through the current Prisma 7 config API, not a deprecated schema datasource URL.
- Added src/infrastructure/database/database.module.ts, prisma.service.ts and prisma.service.spec.ts. DatabaseModule exports one DI-owned client with PrismaPg, connection/query bounds and Nest initialization/shutdown hooks.
- Added HealthService and updated health module/controller wiring. Liveness never queries PostgreSQL; readiness queries SELECT 1 and returns a safe 503 on failure. HTTP error filtering supplies a generic service-unavailable response without raw driver details. Transient database unavailability leaves the application live and permits later recovery; malformed/missing DATABASE_URL fails configuration validation.
- Updated environment configuration/tests and .env.example. Added separate Jest database configuration, real PostgreSQL tests, offline setup and readiness success/failure/recovery tests. Default tests do not need a database; the real suite requires TEST_DATABASE_URL and does not mock or skip connectivity.
- Updated npm scripts/lockfile, generated-file ignore rules, ESLint/TypeScript configuration and CI. Added database architecture documentation; updated README, AGENTS.md, architecture overview and this progress record.

### Dependencies and decisions

- Matching stable versions: prisma, @prisma/client and @prisma/adapter-pg 7.10.1. The latest Prisma CLI tag resolves to an 8.0.0 release candidate, so it was intentionally not selected.
- Added pg 8.23.1, dotenv 18.0.10, @types/pg 8.23.1 and explicit @jest/globals 30.5.2.
- Scoped @prisma/config's Effect dependency to the compatible 3.22.1 patch using an npm override, resolving the newly introduced high-severity advisory. Prisma validation/generation and installation passed with the override. Audit now reports the existing 18 moderate Jest tooling findings and zero production vulnerabilities.
- No seed or SQL migration was invented. The schema has no models, and Prisma's diff from empty returns only an empty-migration comment. Keep the provider lock; create the first meaningful SQL migration with the first approved schema change. No database migration was applied locally.
- Future design: shared PostgreSQL database with tenant-scoped records, explicit authorization and tenant-aware constraints; exact financial arithmetic and transactional/idempotent postings. No business models, tenant entities, authorization or RLS are implemented.

### Executed verification

- npm install: passed, including automatic postinstall Prisma Client generation. No database secrets or .env file were created or committed.
- npm run db:validate and npm run db:generate: passed. Prisma formatting and empty-schema migration diff also passed.
- npm run typecheck, npm run lint, npm test, npm run build and npm run format:check: passed using Node 24.22.3. Default tests: 3 suites, 27 tests passed. These include mocked readiness success/failure/recovery; they do not establish real PostgreSQL success.
- docker compose --env-file .env.example config --quiet: passed.
- Attempted hidden Docker Desktop startup and docker compose --env-file .env.example up -d --wait postgres: failed because the daemon is unavailable. Docker's startup log reports access denied launching com.docker.build.exe. No containers or volumes were reset/deleted.
- Ran npm run test:db with the documented example TEST_DATABASE_URL: failed (2 tests). A PostgreSQL server at 127.0.0.1:5432 returned authentication failure 28P01 for the example user; readiness returned 503. No real successful query or healthy database readiness is claimed. No accounts or tables were created/modified.
- Compiled production application smoke check on an isolated free HTTP port and deliberately unreachable database: passed startup, liveness HTTP 200, readiness HTTP 503 and secret-free error/log checks. The smoke process was stopped afterward. An initial log read hit a Windows sharing lock; rechecking after process shutdown succeeded.
- The CI workflow now includes a PostgreSQL 18 database job, but no GitHub run was executed. Production migration deployment and healthy readiness remain unverified locally pending an accessible dedicated database.
- No authentication, business entities, GraphQL, Redis/BullMQ, frontend, data reset, commits, pushes or deployments were introduced.

## Task 1.2.1 - Infrastructure finalization and live verification (2026-11-25)

### Runtime and dependency compatibility

- Independently verified Node 24.22.3 and npm 11.19.1 using C:\dev-tools\node24 through process-local PATH. process.execPath and a node child launched by npm exec both resolve to C:\dev-tools\node24\node.exe. where.exe lists the portable launchers before system Node/npm.
- Checked all 748 lockfile entries, including production, development and optional/transitive packages. Of these, 467 declare engine requirements; no declared Node/npm ranges are incompatible with Node 24.22.3/npm 11.19.1. npm ls --depth=0 passes with no missing/invalid direct dependencies.
- System Node C:\Program Files\nodejs\node.exe still reports 22.17.0. No installation, upgrade, NVM, permanent PATH modification, package version change or engine requirement change was performed. Package and lockfile were preserved.
- The restricted sandbox could not read Docker configuration/access its named pipe. Approved elevated command execution successfully accessed Docker Desktop 4.100.1, Engine 29.9.3 (Linux) and Compose 5.7.1; docker version and docker info passed. This is an execution permission requirement, not an unresolved Docker outage.

### Review findings and targeted corrections

- Existing PostgreSQL 18 volume convention, persistent named volume, health check, Prisma 7 ESM configuration, PostgreSQL adapter, singleton DI, lifecycle handling and safe readiness error strategy were retained. No production application logic required changes.
- Corrected compose.yaml, .env.example, local ignored .env, CI and documentation from the old host port to 5434. Internal container port remains 5432 and host exposure remains loopback-only. Port 5434 had no listener, a bind probe passed, and Windows IPv4 excluded ranges did not include it. Docker binding then succeeded.
- Added test/helpers/database-target.ts and offline guard tests. Before any client opens, the real suite requires loopback development/test URLs on the configured dedicated port (default 5434; 5432/5433 forbidden), matching usernames and a distinct exact hanoflow_test database. It verifies POSTGRES_USER when set. CI now provisions distinct development/test databases rather than sharing one target.
- Extended real integration tests with current_database() and the actual PostgreSQL statement_timeout setting (2s). Existing SELECT 1 and real HTTP tests remain unmocked and enabled. No tests were skipped or weakened.
- Updated README.md, AGENTS.md, docs/architecture/OVERVIEW.md, docs/architecture/DATABASE.md and this file. Runtime-specific paths remain documentation only, not application code, cross-platform scripts, CI or package engines.

### Dedicated database and isolation

- The initial Docker inventory contained only the user's exited hello-world container and default networks; there were no conflicting HanoFlow resources. No existing containers, networks or volumes were removed.
- No .env existed. Created an ignored local .env with a cryptographically generated dedicated password; no password or credential-bearing URL was displayed or committed. Existing secrets were not overwritten.
- Started only Compose project hanoflow-backend's postgres service. Final container: hanoflow-backend-postgres-1, image postgres:18, observed PostgreSQL 18.7, healthy, mapped 127.0.0.1:5434 to 5432/tcp. Persistent mount: hanoflow-backend_postgres-data at /var/lib/postgresql; project network: hanoflow-backend_default.
- Authenticated over the host TCP mapping and verified current database hanoflow, user hanoflow and internal server port 5432. Created only the additive separate logical database hanoflow_test and verified its identity and SELECT 1. Both use the dedicated container; neither uses unrelated host services.
- The same pre-existing listeners remain on ports 5432 (PID 7820) and 5433 (PID 6948). No unrelated PostgreSQL service was stopped, reconfigured or queried by the live tests. The temporary NestJS process used free application port 49291 and was stopped afterward; PostgreSQL was left healthy.

### Quality gates and live acceptance evidence

| Check                                                  | Result                                                 |
| ------------------------------------------------------ | ------------------------------------------------------ |
| Portable runtime and npm child executable              | Passed: Node 24.22.3 / npm 11.19.1                     |
| Locked engines / installed direct dependencies         | Passed: no incompatible declared ranges, npm ls exit 0 |
| Docker Engine / Compose / dedicated port / health      | Passed                                                 |
| Prisma schema validation and client generation         | Passed                                                 |
| Prisma real SELECT 1 / test identity / session timeout | Passed                                                 |
| Offline tests                                          | 4 suites, 39 tests passed                              |
| Real PostgreSQL tests                                  | 1 suite, 4 tests passed, no mocks                      |
| TypeScript / ESLint / formatting / production build    | Passed                                                 |
| Healthy HTTP liveness / readiness                      | 200 / 200                                              |
| Dedicated database stopped: liveness / readiness       | 200 / 503, safe generic response                       |
| Database restarted: liveness / readiness               | 200 / 200, same NestJS PID 14404 throughout            |
| Credentials in HTTP responses or application logs      | None detected                                          |
| Final dedicated container status                       | Healthy on 127.0.0.1:5434                              |
| Existing services                                      | Original listener PIDs unchanged                       |

- Real test initialization and app.close teardown exercised database client creation/cleanup; the test process exited without forced exit or leaked-handle warnings. The outage test restored only HanoFlow's service before stopping the temporary application.
- npm audit reports 18 moderate development findings, zero high/critical findings; npm audit --omit=dev reports zero findings. No audit fix or dependency changes were applied. GitHub Actions was not executed; its updated job remains unverified on GitHub.

### Migration status and remaining concerns

- The Prisma schema still has no models. Migration diff from empty succeeds and returns only an empty-migration comment. No SQL migrations, artificial tables, seeds, baselines or resets were introduced.
- db:migrate:status connects to hanoflow on 5434 and exits 1 with no migrations found/current database not managed by Prisma Migrate. This accurately reflects the intentionally absent initial history, not a connectivity failure. Create the first meaningful migration only when a separately approved schema change exists.
- Non-blocking concerns remain: 18 moderate development audit findings, Jest's ESM experimental VM warning, workstation-specific runtime activation and unexecuted GitHub Actions. All Task 1.2.1 acceptance criteria were verified locally.
- No authentication, tenants, business entities, GraphQL, Redis/BullMQ, frontend changes, data deletion, commits, pushes or Task 1.3 work were performed.

## Task 1.3 - GraphQL and REST API infrastructure (2026-11-25)

### Initial state, runtime and dependencies

- Repository root: D:\HANO LINK PROJECTSSSSS\HanoFlow or HanoShip\hanoflow-backend; branch master. HEAD had no commit and all project files were untracked. Existing files and user work were preserved; no commits, staging, remotes or pushes were created.
- Verified Node 24.22.3 / npm 11.19.1 and process.execPath C:\dev-tools\node24\node.exe before npm commands, activating PATH only inside each command process. System Node 22.17 and permanent PATH remain unchanged.
- Evaluated official Nest GraphQL/Apollo package peers and optional peers before installation. Installed exact stable versions: @nestjs/graphql 14.2.1, @nestjs/apollo 14.2.1, @apollo/server 5.5.2, @as-integrations/express5 1.1.2 and graphql 16.15.0. They support existing Nest 12.6, TypeScript 6, Express 5 and Node 24. No legacy server, federation, optional alternative adapter, forced peers or new overrides were introduced.
- npm ls --depth=0 and the complete npm ls --all tree passed. Checked 825 lockfile entries / 515 engine declarations; no Node/npm incompatibilities. Existing direct framework/database/tool versions were retained.

### Implementation and files

- Added src/infrastructure/graphql/api-graphql.module.ts, graphql.config.ts, graphql-context.ts, graphql-errors.ts, query-limits.ts and query-limits.spec.ts. Apollo serves only /graphql, uses code-first decorators and generates a sorted schema in memory; no SDL artifact/runtime file writes.
- Added src/modules/health/health.resolver.ts. Added shared liveness logic to HealthService and reused it from REST and GraphQL. Updated AppModule and HealthModule wiring; no Prisma schema/business models or production mutations were added.
- Added src/common/http/request-metadata.ts and updated shared setup: server-generated correlation UUIDs, x-request-id response headers, safe structured completion logs and explicit 100 KB body limits.
- Updated the existing exception filter to branch on transport. REST envelopes remain unchanged. GraphQL uses standard data/errors responses, safe codes/messages and request IDs; arbitrary internal extensions, variable values, SQL/credentials and stack traces are removed. Unexpected errors log metadata only.
- Existing validated NODE_ENV determines GraphQL IDE/introspection policy: development only. Test/production disable them. No extra environment variables, hardcoded production URL or deprecated Playground setting was needed.
- Apollo CSRF prevention remains enabled; batching and automatic persisted queries are disabled. Coarse ceilings: 2,000 parse tokens, depth 20 and 500 expanded fields per operation, counting aliases and fragments with cycle termination. A standard full introspection query measured depth 15 / 220 fields; ceilings were adjusted after a new test exposed overly restrictive initial values. Full development tooling and oversized-query tests both pass.
- Added test/graphql.e2e-spec.ts with test-only DTO/resolver fixtures. Updated package.json/package-lock.json for the five required dependencies. No existing tests were removed or weakened. README.md, AGENTS.md, architecture OVERVIEW.md and this file were updated; docs/architecture/API.md was created.

### Verification

| Check                                                           | Result                                           |
| --------------------------------------------------------------- | ------------------------------------------------ |
| Peer/engine compatibility and complete npm tree                 | Passed                                           |
| Prisma validation / client generation                           | Passed                                           |
| Offline unit/application tests                                  | 6 suites, 65 tests passed (39 previous + 26 new) |
| Real PostgreSQL integration tests                               | 1 suite, all 4 tests passed, no mocks            |
| TypeScript / ESLint / formatting / production build             | Passed                                           |
| Deterministic in-memory schema and compiled startup             | Passed                                           |
| Global GraphQL DTO validation / public codes / sanitized errors | Passed                                           |
| Context request / correlation / secret-free logging             | Passed                                           |
| Development full introspection / GraphiQL                       | Passed                                           |
| Production introspection and interactive tooling disabled       | Passed                                           |
| Body/field bounds, CSRF and batching                            | Passed                                           |
| Duplicate/prefixed GraphQL routes absent                        | Passed                                           |

- Compiled production entrypoint live POST /graphql returned HTTP 200 with data.health.status ok. The same running application returned HTTP 200 for /api/v1/health and /api/v1/health/ready against the dedicated PostgreSQL database.
- Live invalid GraphQL documents returned a sanitized/correlated HTTP 400, and production introspection was blocked. A separate temporary launcher injected one health-service exception in memory: the resolver returned HTTP 200 with data null, INTERNAL_SERVER_ERROR and matching correlation ID, without its injected credentials/SQL. The next health query recovered. No production source, schema or endpoint was modified for fault injection.
- Both temporary application processes were stopped; application logs and responses were checked for credential leakage. The existing hanoflow-backend PostgreSQL container remains healthy on 127.0.0.1:5434. No database stop/reset, port change or unrelated service modification was performed in this task.
- Executed package metadata queries, npm install, npm ls, engine checks, Prisma scripts, typecheck/lint/tests/build/format checks, live HTTP requests and audits. A targeted npm update of @graphql-tools/utils made no resolving change. GitHub Actions was not executed; its existing scripts automatically discover the new offline tests.

### Audit and deferred security

- Full audit: 19 findings (18 existing moderate development findings plus 1 new high finding). Production-only audit: 1 high finding, zero other findings.
- The new production advisory is GHSA-c4qx-w738-7hr3, prototype pollution in @graphql-tools/utils mergeIncrementalResult. Apollo 5.5.2 resolves the affected 12.0.1 branch and its declared range excludes patched 12.0.2+. Nest GraphQL separately resolves 12.1.0. A range-compatible update did not resolve the Apollo copy. No forced fix, dependency downgrade or new override was applied, and exploitability of unused paths is not assumed away. Resolve through a reviewed compatible change before deployment.
- Authentication, authorization, trusted tenant scope, schema-aware cost/pagination, rate limits and production exposure policy remain future work. Coarse operation limits are not database-cost protection. The API is not claimed production-secure. Existing Jest experimental VM warnings and the production advisory remain technical debt.
- No system Node/permanent PATH changes, PostgreSQL port/data changes, business entities, authentication, federation, frontend, Redis/BullMQ, commits, pushes or Task 1.4 work were introduced.

## Task 1.3 — Manual Recovery Closure

**Status:** Functionally completed for local development.

**Date:** 25 November 2026

### Verification results

- Dependency configuration restored.
- Backup creation and integrity verification completed.
- Unfinished maintenance work archived outside the repository.
- TypeScript, ESLint, Prettier and build checks passed.
- Prisma schema validation passed.
- Application tests: 65/65 passed.
- PostgreSQL integration tests: 4/4 passed.
- PostgreSQL container healthy.
- Total: 69/69 tests passed.

### Outstanding technical debt

- One high-severity production dependency advisory: GHSA-7mx3-vvmw-hjmv.
- 18 moderate dependency findings.
- Four npm install-script warnings.
- Exact original lockfile restoration is not guaranteed.

The project owner approved temporary local development continuation. Production deployment remains blocked until the outstanding production security advisory is resolved.

### Next task

Task 1.4 — Redis and BullMQ infrastructure.

## Task 1.4.2 - Redis infrastructure (2026-11-25)

### Scope and preflight

- Implemented only the owner-approved Redis subtask. Backend root verified using
  Git. Portable Node 24.22.3/npm 11.19.1 and process.execPath verified with
  process-local PATH; system Node/permanent PATH unchanged.
- Before changes, npm ls --depth=0 passed; audit reported 18 moderate development
  findings and one high production finding. Current advisory is
  GHSA-7mx3-vvmw-hjmv (GraphQL Tools mergeDeep), confirming the recovery closure;
  older Task 1.3 advisory descriptions remain preserved as historical records.
- Docker inventory showed only healthy HanoFlow PostgreSQL and exited hello-world.
  Port 6380 had no listener. Docker/registry checks required elevated execution.

### Implementation

- Installed exact runtime ioredis 6.1.0 with scripts disabled for this additive
  installation. Added five lockfile entries. Compared every existing lockfile
  package version against the pre-install snapshot: none changed. Existing
  package constraints and Prisma Effect 3.22.1 override retained.
- Added compose Redis service: redis:8.2.11-bookworm, 127.0.0.1:6380 -> 6379,
  dedicated hanoflow-backend_redis-data at /data, AOF yes/everysec, maxmemory
  268435456 bytes, noeviction, PING health check, 30s stop grace. No restart
  policy, matching PostgreSQL. Started only Redis with --no-deps.
- Added non-global RedisModule, private lazy-client DI provider, typed URL/probe
  configuration, RedisService and unit tests. Initial connection wait bounded at
  2s, PING at 1s; no offline queuing/replay or command retries. Jittered automatic
  reconnect capped at 5s. Safe transition-only logging and immediate read-only
  probe disconnect on shutdown. No queue or cache operations.
- Added required REDIS_URL and QUEUE_PREFIX validation; updated .env.example and
  appended missing Redis settings to ignored local .env without replacing existing
  credential values. REDIS_PORT is Compose-only; prefix hanoflow-dev is validated
  but unused. Explicit database indexes 0–15 are supported; URL options/fragments
  are rejected rather than passed through to ioredis.
- HealthModule explicitly imports RedisModule. Readiness probes PostgreSQL and
  Redis concurrently and adds redis: up on success. Either failure returns safe 503. REST liveness and GraphQL schema/liveness remain unchanged.
- Updated offline HTTP/GraphQL fixtures and PostgreSQL suite fixtures. The four
  database tests retain real Prisma, target guard and separate hanoflow_test;
  only Redis is overridden. No default test contacts Redis.

### Verification

| Check                                                  | Result                                             |
| ------------------------------------------------------ | -------------------------------------------------- |
| Existing locked dependency versions / Prisma override  | Preserved                                          |
| Dependency tree after install                          | Passed                                             |
| TypeScript / ESLint                                    | Passed                                             |
| Application tests                                      | 8 suites, 97 tests passed (65 existing + 32 added) |
| Real PostgreSQL integration                            | 1 suite, 4 tests passed                            |
| Production build / Prisma validation                   | Passed                                             |
| Redis PING / settings / health / volume / loopback     | Passed                                             |
| Compiled dist/main.js REST liveness                    | 200, status ok                                     |
| Compiled REST readiness with real PostgreSQL and Redis | 200, status ok/database up/redis up                |
| Compiled production GraphQL health                     | 200, data.health.status ok                         |
| Real compiled Nest init/app.close lifecycle            | Passed                                             |
| Captured compiled application logs                     | No configured secret values detected               |

- First checks exposed test-only lint/type issues and a fake-timer assertion
  affected by workstation Console Ninja instrumentation. Corrected spy typing and
  excluded nextTick/setImmediate from fake timers; no behavior tests removed.
- Full audit after installation: unchanged 19 findings (18 moderate, 1 high).
  Production audit: unchanged 1 high, zero other findings. No audit fixes applied.
- Both containers left healthy; PostgreSQL was not restarted, reconfigured or
  modified. Temporary application processes were stopped and verification
  launchers removed. Windows native signal delivery was not separately verified;
  explicit real app.close and unit lifecycle cleanup were verified.
- Automated real Redis outage/restart/persistence recovery remains Task 1.4.4;
  only offline failure/recovery and healthy live connectivity were exercised.
  GitHub Actions was not run. Existing Jest experimental VM warning remains.

Final Prettier formatting check passed. The original package manifest is identical
apart from the approved ioredis addition; every pre-existing lockfile package entry
is unchanged, including metadata. Redis reports version 8.2.11, AOF enabled and
successful AOF write/rewrite status. PostgreSQL's original start time and binding
were preserved. Final compiled healthy checks and app.close passed after review.

### Boundaries and next task

No decisions beyond approved infrastructure scope. Probe-only immediate disconnect
is appropriate because there are no writes to drain. BullMQ and @nestjs/bullmq
were not installed; no workers, queues, business models, migrations, authentication,
tenant features, data deletion, commits, staging, pushes or deployment occurred.
Production remains blocked by the existing high advisory. Task 1.4.3 has not
started; await owner review and explicit approval.

## Task 1.4.3 - BullMQ integration and worker foundation (2026-11-25)

### Authorization, baseline and dependencies

- Implemented only the approved Task 1.4.3. Read current guidance, README, progress,
  API/overview/Redis architecture and approved Task 1.4.1 conversation plan.
- Verified Git repository root, portable Node 24.22.3/npm 11.19.1 and executable
  path through process-local PATH. No system runtime or permanent PATH change.
- PostgreSQL and Redis healthy before/after; original container start times and
  bindings preserved. No isolated Redis test container/listener on port 6381.
- Registry peers explicitly accept Nest 12, BullMQ 6 and ioredis >=5. Node engine
  checks accept the existing Node 24 runtime. Installed exactly bullmq 6.7.10 and
  @nestjs/bullmq 12.0.2 with scripts disabled. Existing ioredis remains 6.1.0.
- Installation added 13 packages on this platform and 18 lockfile entries,
  including optional platform packages. Compared all original package versions:
  none changed. Existing manifest constraints and Prisma Effect override preserved.
  Some existing dev-only dependency metadata now reflects production reachability;
  no package version was upgraded. New declared Node/npm engines are compatible.
- npm ls --depth=0 and full npm ls --all passed. Baseline and final audit both
  report 18 moderate development findings plus one high production finding.
  Production-only audit remains one high: GHSA-7mx3-vvmw-hjmv. No fixes/overrides.
- New install warning: transitive node-abort-controller 3.1.1 is deprecated because
  supported Node versions supply AbortController. No replacement was forced.

### Implementation and decisions

- Added queues.module.ts, queue.config.ts, queue.constants.ts, owned-redis.ts,
  queue-runtime.service.ts and associated tests under src/infrastructure/queues.
  AppModule explicitly imports QueuesModule. Root configuration creates no
  producer, worker, job or queue Redis connection.
- Native BullModule.registerQueueAsync supplies injectable typed Queue providers.
  QueuesModule.registerWorker registers DI-owned processor classes through a
  shared non-global core/runtime rather than upstream unbounded WorkerHost close.
  Optional explicit dependency-module imports support future application services.
  Approved upstream internal global/configuration exception is documented;
  HanoFlow modules remain non-global. No global constructor/client-factory mutation.
- Existing REDIS_URL/QUEUE_PREFIX are reused. Producer commands have 2s connect
  and publication budgets, zero command retries, no offline buffering/replay.
  Workers use independent original/blocking connections, maxRetriesPerRequest
  null, no short command timeout and jittered reconnect capped at 5s.
- Defaults: 3 attempts, exponential backoff from 1000ms, concurrency 1, completion
  retention 86400s/1000 jobs and failure retention 604800s/5000 jobs. BullMQ prefix
  is used, never ioredis keyPrefix. Queue/job names are validated/versioned.
- Shared lifecycle rejects publication, pauses workers, drains active jobs up to
  29s and reserves the remaining second of a single 30s budget for cleanup.
  Calls worker.close(true) only after managed drain, then closes native queues.
  Finally aborts cooperative signals and disconnects all owned originals/duplicates.
  Shutdown is idempotent; error/timeout cleanup does not merely leave reconnecting
  clients behind. Root queue-module teardown precedes deeper persistence teardown.
- Safe logs include resource/queue, allowlisted job/operation, attemptsMade,
  duration when observed and UUID correlation metadata. Raw errors, job payloads,
  results and credentials are omitted. No identity/tenant authorization inferred.
- Added test-only InfrastructureQueueModule and InfrastructureProcessor outside
  production compilation. A nonce payload returns deterministic verified true;
  optional failUntilAttempt supports controlled failures before the third attempt.
  No enqueue endpoint or GraphQL mutation. GraphQL offline config fixture includes
  existing Redis/prefix fields for the new root config provider.
- Supporting runtime/ownership files and the managed worker registration convention
  adapt the proposed structure to enforce deadlines; no scope expansion.

### Actual verification

| Check                                               | Result                                               |
| --------------------------------------------------- | ---------------------------------------------------- |
| Dependency peers/tree/new engines/existing versions | Passed/preserved                                     |
| TypeScript / ESLint                                 | Passed                                               |
| Application tests                                   | 12 suites, 140 tests passed (97 previous + 43 added) |
| Real PostgreSQL integration                         | 1 suite, 4 tests passed; real Prisma/guard preserved |
| Production build / Prisma validation                | Passed                                               |
| Compiled dist/main.js REST liveness                 | 200, status ok                                       |
| Compiled REST readiness, live PostgreSQL + Redis    | 200, database up and redis up                        |
| Compiled production GraphQL health                  | 200, unchanged data.health.status ok                 |
| Compiled Nest init/app.close                        | Passed, no queues registered                         |
| Captured compiled application logs                  | No configured secret values detected                 |
| Final audit                                         | Unchanged: 18 moderate / 1 high / 0 critical         |

- New tests cover configuration/defaults, prefixes/names, policy separation,
  publication deadlines, safe errors/logs, original/blocking duplicate cleanup,
  drain/forced shutdown, idempotency, root-before-persistence hook ordering and
  explicit Nest producer/processor registration using overrides.
- Processor result/retry contract was tested by direct offline invocation. Native
  Queue/Worker execution, Redis job persistence and BullMQ retry scheduling were
  not executed and are not claimed passed. No isolated test Redis environment exists.
- Implementation checks initially exposed test-only literal typing/lint issues and
  ioredis/BullMQ option declaration differences. Narrowed the option allowlist and
  explicitly retained legacy replies without casts, version changes or suppressions.
  Final strict checks passed. Existing Jest experimental VM and Console Ninja
  instrumentation output remain; no configuration changes were made for them.
- Existing REST/GraphQL, Redis readiness implementation, PostgreSQL, environment
  validation and structured logging were preserved. No container was started,
  stopped, modified or recreated. Temporary verification launcher was removed.

Final Prettier formatting check passed. The final 140 application tests plus four
real PostgreSQL tests total 144 passing tests. Both containers retained their
original start times and loopback bindings. Production dist contains no test-only
queue/processor fixtures. All original manifest fields are unchanged apart from
the two exact approved dependency additions.

### Remaining work and boundaries

Task 1.4.4 must establish a guarded isolated Redis instance on loopback port 6381,
verify instance identity and per-run prefixes before constructing real queues,
then verify enqueue/execution/retry timing, outage/recovery, persistence, real
shutdown and CI. No real test jobs were executed against development Redis.
This task did not create that environment or a real queue suite. GitHub Actions
and native Windows signal delivery were not executed.

Timeouts can have ambiguous enqueue outcomes. Future business processors must be
idempotent, honor AbortSignal and bound external I/O; JavaScript cannot terminate
arbitrary non-cooperative callbacks. Retention is lazy, not a backlog capacity cap.
Production remains blocked by the unchanged advisory and exposure/security work.

No business queues/operations, models/migrations, authentication/authorization,
multi-tenancy, caching, notifications, outbox, dependency upgrades, forced peers,
new overrides, staging, commits, pushes or deployment. Task 1.4.4 has not started;
await owner review and explicit approval.

## Task 1.4.4 - Real Redis/BullMQ integration and foundation closure (2026-11-25)

### Scope, environment and isolation

- Read current AGENTS, README, progress, Redis/queue/overview/API architecture,
  source lifecycle, test fixtures and CI conventions. Verified backend root,
  portable Node 24.22.3/npm 11.19.1/process.execPath. Existing PostgreSQL and
  development Redis were healthy; port 6381 had no listener before setup.
- No dependencies installed or upgraded. The lockfile and all existing dependency
  configuration/Prisma override remain unchanged. Added only npm test/setup scripts.
- Added compose.redis-test.yaml: independent hanoflow-redis-test project/service
  redis-test, redis:8.2.11-bookworm, 127.0.0.1:6381 -> 6379, own persistent
  hanoflow-redis-test_redis-test-data at /data, AOF everysec, 256MiB/noeviction,
  PING health check and 30s stop grace. Existing development services untouched.
- scripts/redis-test.mjs creates ignored .env.redis-test only if absent, validates
  fixed endpoint/UUID, checks container project/service/image/volume/binding and
  environment identity, and provisions a marker with SET NX without overwriting.
  Lifecycle actions additionally enforce the previously verified exact container ID.
- Added test/helpers/redis-target.ts, offline guards, real Jest configuration,
  setup-redis-env.ts and queues.redis-spec.ts. Explicit TEST_REDIS_URL has no
  REDIS_URL fallback. Every queue prefix is unique to run/application; cleanup
  verifies identity and unlinks only current-run prefixes, never global databases.
- Real Redis tests use AppModule and test-only fixtures, substituting PostgreSQL
  only. Four real PostgreSQL tests retain actual Prisma and their target guard.
  Default application tests remain independent of live infrastructure.

### Corrections and implementation details

- Extended only test fixtures with permanent failure and held/released/cancelled
  job controls. Production compilation contains no fixtures or test endpoints.
- Added prefix/role connection names to make owned-client cleanup observable.
- Initial real-suite iteration failed due to harness use of removed Queue.client
  and protected closure properties. Corrected tests to use public BullMQ 6 backend
  APIs and observable Redis client inventories. No library internals were patched.
- Subsequent full suite passed 10/11 checks but exposed cold-start queue recovery:
  BullMQ cached the first connect rejection from an untouched lazy client, even
  though ioredis later reconnected. Narrow correction: attach safe listeners, start
  each owned connection without awaiting it, then hand an already-connecting client
  to BullMQ. Its initialization now waits for ready/end across reconnects.
  Added an offline ordering regression; the real cold-start recovery case passed
  on the same application after correction. No architecture/dependency changes.
- All marker/container checks precede queue creation or lifecycle operations;
  deliberately unavailable startup retains identity verified immediately before
  stopping that exact test container. No arbitrary instance adoption.
- Added a separate Redis GitHub Actions job using the same pinned Compose setup
  and guarded npm lifecycle commands. Existing application/database jobs preserved.
  GitHub Actions was not executed; local configuration validation is separate.

### Verification record

| Check                                               | Final result                            | Reported test duration    |
| --------------------------------------------------- | --------------------------------------- | ------------------------- |
| Offline application/unit/HTTP/GraphQL               | 13 suites, 155/155 passed               | 10.705s                   |
| Real PostgreSQL                                     | 1 suite, 4/4 passed                     | 3.925s                    |
| Real Redis/BullMQ                                   | 1 suite, 11/11 passed, no skipped tests | 64.386s                   |
| Combined                                            | 15 suites, 170/170 passed               | Per-suite durations above |
| TypeScript / ESLint                                 | Passed                                  | —                         |
| Production build / Prisma validation                | Passed                                  | —                         |
| Dependency tree                                     | Passed, no problems                     | —                         |
| Lockfile / dependency constraints / Prisma override | Unchanged                               | —                         |
| Workflow YAML/jobs/always cleanup / Compose config  | Locally validated                       | —                         |
| Compiled production REST liveness/readiness         | 200 / 200, unchanged contracts          | —                         |
| Compiled production GraphQL health                  | 200, data.health.status ok              | —                         |
| Real compiled init/app.close                        | Passed                                  | —                         |
| Captured compiled logs                              | No configured secret values detected    | —                         |

- All original 144 tests/coverage preserved. Added 14 offline target-guard cases,
  one offline cold-start ordering regression and 11 real Redis/BullMQ cases.
- Real successful publication, waiting/active/completed transitions, deterministic
  return value and correlation persistence passed. Identical job IDs remained
  independent across prefixes, including after cleaning one prefix.
- Two controlled failures followed by success passed with final observed gaps of
  1017ms and 2014ms. Terminal failure stopped after exactly three real attempts.
- Liveness and GraphQL health stayed 200 during isolated Redis outage; readiness
  returned safe 503. Producers failed within budget. Existing workers/readiness
  reconnected; cold-start initialization while unavailable recovered on the same
  app after the correction. Only the isolated container was controlled.
- A paused waiting job and instance marker survived a normal Redis restart and
  processed successfully afterward. This does not claim crash/power-loss testing.
- Active work drained on release; new publication was rejected during shutdown.
  The real deadline/cancellation case took 29022ms, within the 30s budget and test
  scheduling tolerance. Real shutdown while Redis was unavailable also passed.
  Worker/queue connections closed and inventories returned to one test observer
  after every case. Jest exited normally with detectOpenHandles and no leaked-
  handle warning or forced exit.
- A mismatched marker was rejected and a deliberately wrong container ID could
  not stop Redis. Cleanup left only the identity marker (DBSIZE 1) in the isolated
  instance. No infrastructure-verification keys were found in development Redis.
- Final full audit is unchanged: 18 moderate, one high, zero critical. Existing
  production GraphQL Tools advisory GHSA-7mx3-vvmw-hjmv remains unresolved.
- PostgreSQL start time remained 2026-11-25T12:12:17.353549675Z; development Redis
  remained 2026-11-25T15:12:48.942612454Z, with healthy original loopback bindings
  5434/6380. The independent test Redis is left healthy on 6381 with storage intact.
- Initial API-mismatch harness failures and the subsequent 10-pass/1-fail cold-start
  run are documented above. The corrected cold-start focused regression passed,
  followed by the unfiltered 11/11 final suite. A temporary CI validator initially
  referenced unavailable npm yaml; used pre-existing Python PyYAML instead without
  installing anything. Intermittent sandbox launcher failures required elevated
  execution; no unrelated process/service or permanent system setting was changed.

### Foundation closure and limitations

Phase 1 is functionally complete for local development only after all local
acceptance checks passed. Final Prettier formatting and lifecycle-tool syntax
verification passed.
GitHub Actions execution and native Windows signal delivery were not performed.
Normal AOF restart persistence is verified; abrupt crash/power-loss durability,
production HA/capacity/backups/security remain outside this task. Cancellation is
cooperative; future business handlers require bounded I/O and idempotency.

Updated README, AGENTS, Redis/queue/overview architecture and new TESTING.md with
setup, identity, commands, CI and verification boundaries. No extra dependencies,
version upgrades/overrides, business features/queues, authentication/authorization,
tenant logic, schema/migrations, caching, notifications, outbox, volume deletion,
Git staging/commits/pushes or deployments. Phase 2 has not started. Stop for owner
review and explicit approval of any next implementation scope.

## Task 2.2 — Core identity schema and first migration (2026-11-26)

### Authorization and pre-implementation review

- Owner accepted Task 2.1 architecture and explicitly authorized only Task 2.2.
  Both platform-controlled and self-service onboarding are approved directions.
  The earlier Docker-unavailable review stopped before implementation; owner
  started the existing services and explicitly resumed this task.
- Re-read the full Task 2.2 attachment, AGENTS, README, progress, architecture,
  Prisma/configuration, DatabaseModule/PrismaService, target guards, real tests,
  Compose, manifest/lock and CI. Repository hanoflow-backend, clean initial tree,
  branch feature/phase-2-identity, HEAD b1b23c0 were verified.
- Portable runtime verified: Node 24.22.3, npm 11.19.1,
  C:\dev-tools\node24\node.exe; process-local PATH only. Dependencies/Prisma override
  unchanged. No installation, upgrade, shadow database or new privilege request.
- Docker inspections found the original PostgreSQL/Redis/test Redis healthy on
  loopback 5434/6380/6381. Existing PG services on 5432/5433 were untouched.
- Before writing schema, read-only transactions inspected BOTH actual databases:
  hanoflow and hanoflow_test, user hanoflow, PostgreSQL 18.7, public schema, UTC,
  en_US.utf8 locale, UTF8 Unicode collation support. Catalog inventory found no
  non-system relations, migration table, enums, public routines/domains or data.
  Only public schema and the standard plpgsql extension existed. No conflicts or
  drift were found. URL guards ran before connecting; deployment additionally
  required exact 127.0.0.1:5434, expected database and only schema=public options.

### Implemented schema and technical decisions

- Four models only: global User, company Tenant, Membership and minimum AuditEvent.
  Native UUIDv4 comes from PostgreSQL gen_random_uuid() for Prisma and direct SQL;
  timestamptz(3) stores instants. Prisma maintains updatedAt on Prisma writes;
  direct SQL writers must do so explicitly. No extension/trigger was introduced.
- User/tenant begin PENDING. All approved lifecycle states are native enums.
  Canonical email remains unique after deactivation; slugs remain unique after
  closure. No email/slug reuse or release policy/workflow was silently added.
- Display email is preserved; canonical email trims exact outer ASCII whitespace
  then uses PostgreSQL 18 pg_unicode_fast Unicode full lowercasing. C collation
  provides byte-exact validation/uniqueness independent of cluster locale/ICU.
  SQL rejects blank/mismatched canonical values. No provider-specific rewriting,
  ownership verification, full syntax validator or SMTP policy was added.
- Slug is 1–100 lowercase ASCII alphanumeric characters with single hyphen
  separators; name is bounded and nonblank. Limits and normalization are technical
  defaults within approved scope; no onboarding policy or owner field exists.
- Membership unique (tenantId,userId), unique (tenantId,id), user/status and
  tenant/status/id indexes. REMOVED iff removedAt exists; removal cannot predate
  first joinedAt. Future reactivation must reuse the row, clear removedAt and
  audit the transition; no workflow or automatic audit writer exists now.
- Audit scopes PLATFORM/TENANT express namespace, null actor expresses a system
  event in either namespace; scope and tenant presence must agree. Outcomes are
  SUCCESS/FAILURE/DENIED. Correlation UUID persists; target identifier may be null
  when no target exists. Bounded metadata accepts only an object up to 4096 bytes
  in PostgreSQL JSONB text representation. Future writers require per-action safe
  allowlists/redaction; shape/size cannot recognize secrets. No public writer.
- Four FKs all restrict delete/update, preserving identity references/history.
  Audit has no updatedAt; append-only permissions are NOT implemented. No RLS,
  roles, credentials, owner invariants or complete tenant-isolation claim.
- Detailed field/index/check definitions, ER diagram, deferred product policies,
  future requirements and migration/Studio instructions are in IDENTITY.md.

### Migration safety and deployment sequence

- Created 20261126190000_core_identity with installed Prisma migrate diff
  --from-empty --to-schema prisma/schema.prisma --script, without a datasource or
  shadow database. Reviewed all SQL before application: only four tables, five
  enums, thirteen identity indexes including primary keys, four FKs and eight
  SQL-only CHECK constraints. Added canonical column C collation and transactional
  BEGIN/COMMIT. No DROP, reset, db push, extension/role changes or existing data
  deletion. Preserve this reviewed applied SQL unchanged.
- Initial stricter temporary URL check refused existing schema=public before
  connecting/deploying; allowlisted only that known option after review. An inline
  PowerShell/Node quoting error affected a read-only diagnostic, corrected using
  a temporary script. Neither event changed database state.
- Guarded hanoflow_test migration succeeded first; status up to date, Prisma diff
  empty. All 46 real DB tests passed before development application. Rechecked
  development still empty, then deployed identical SQL; status up to date and
  Prisma diff empty. No new credentials, privileges or shadow database required.
- Both migration records finished successfully with no rollback and identical SHA256
  2c83680416255de3c430b30238525fc9b02b4dfedf96006e245cec3ccfb93bda.
  Final exact row counts in User/Tenant/Membership/AuditEvent are 0 in BOTH databases;
  all owned test fixtures were removed, migration records retained.

### Actual verification

| Command/check                                                                                       | Actual result                                                     | Reported test duration    |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------- |
| npm test                                                                                            | 13 suites, 155/155 passed, original coverage retained             | 18.567s                   |
| npm run test:db                                                                                     | 2 suites, 46/46 passed (4 original + 42 new)                      | 38.955s                   |
| npm run test:redis                                                                                  | 1 suite, 11/11 passed, normal exit with detectOpenHandles         | 60.982s                   |
| Total                                                                                               | 16 suites, 212/212 passed, no skipped tests                       | Per-layer durations above |
| npm run db:format / db:validate / db:generate                                                       | Passed; client 7.10.1 generated into ignored src/generated/prisma | —                         |
| npm run typecheck / lint / build                                                                    | Passed                                                            | —                         |
| npm ls --all --json                                                                                 | Passed, consistent dependency tree                                | —                         |
| db:migrate:deploy / status (test, then development)                                                 | Both succeeded, up to date                                        | —                         |
| Installed Prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code | Both targets exit 0, no difference                                | —                         |
| Compiled production AppModule/bootstrap setup                                                       | Initialized/listened on ephemeral loopback, closed normally       | —                         |
| Compiled REST health / readiness                                                                    | HTTP 200 / 200; real PostgreSQL and Redis up                      | —                         |
| Compiled GraphQL health                                                                             | HTTP 200, data.health.status ok                                   | —                         |
| Package/lock preservation                                                                           | SHA256 identical to pre-implementation snapshots                  | —                         |

The 42 new real tests cover UUID defaults including direct SQL, Unicode/trim email,
duplicate/inconsistent addresses, all lifecycle values/invalid enums, tenant slug
constraints, many-to-many relationships, duplicate/FK/composite references,
removal chronology and same-row reactivation support, unrelated lifecycle
preservation, audit scope/correlation/optional actor/history/metadata, exact
migration checksum and expected tables/checks/indexes/collation. Cleanup uses only
allocated UUIDs; one direct SQL fixture is rolled back in its own transaction.
No offline test duplicates database constraints; original offline guards remain.

Real Redis regression observed retry gaps 1006ms/2020ms and active shutdown budget
29018ms. Only the verified test container was stopped/restarted by existing tests;
it was restored healthy and marker identity verified afterward. Development PG
start time remained 2026-11-26T18:03:22.348485469Z; development Redis remained
2026-11-26T18:03:22.110054088Z. All original bindings and volumes remain intact.
No development jobs were published. Compiled smoke used real development
dependencies, ephemeral loopback HTTP and normal app.close, without public models.

Final `npm run format:check` and `git diff --check` passed. Temporary scripts were
removed, generated/build files remain ignored, and the Git staging area is empty.

### Files, CI and handoff

- Created prisma/migrations/20261126190000_core_identity/migration.sql,
  test/identity.database-spec.ts and docs/architecture/IDENTITY.md.
- Updated prisma/schema.prisma, README.md, AGENTS.md, architecture DATABASE.md and
  OVERVIEW.md, development TESTING.md and this progress record.
- CI change is limited to setting DATABASE_URL to TEST_DATABASE_URL for the
  existing database migration step. Previously it migrated hanoflow while tests
  queried hanoflow_test. Other jobs/checks remain intact. GitHub Actions was NOT
  executed by this agent; owner-reported earlier success remains separate evidence.
- Temporary safety/smoke scripts are removed before handoff. Generated client and
  compiled output stay ignored. No manifest/lock/override, Compose, runtime module,
  target-guard or existing test changes. Existing security advisory and production
  deployment restrictions remain; resolving them requires separate approval.
- Future requirements: credentials/authentication and opaque sessions, RBAC and
  multi-owner invariant, both onboarding workflows, trusted tenant context and
  staged RLS before tenant APIs, retention/anonymization/email and slug reuse
  policies, audit writer/allowlists/immutability and reviewed PostgreSQL upgrades.
- Manual checks: activate Node24, db:validate/generate/typecheck, npm test,
  test:db with original distinct guarded URLs, redis:test:inspect/test:redis, build,
  and existing health queries. Optional Studio instructions are in IDENTITY.md;
  Studio can modify data, so inspect only and verify its listener is loopback.
- No Git staging, commits, pushes, merges or deployments. No Task 2.3 work started.
  Recommend owner review of Task 2.2 before separately specifying/authorizing 2.3.

## Task 2.3 — Password credential foundation (2026-11-26)

### Authorization, review and environment

- Owner confirmed manual Task 2.2 verification/merge and explicitly authorized
  Task 2.3 only. Clean initial tree, expected branch feature/password-credentials,
  HEAD 23dd34a (merged core identity), existing four models/migration verified.
  GitHub's prior success is owner-reported; no GitHub Actions run by this agent.
- Re-read task attachment, AGENTS, README, progress, identity/database/overview,
  schema/migrations, target guard, integration tests, configuration, safe error and
  HTTP logging code, manifest/lock and CI. Portable Node24.22.3/npm11.19.1 at
  C:\dev-tools\node24 verified; system Node/permanent PATH preserved.
- Existing PostgreSQL/development Redis/test Redis healthy at loopback
  5434/6380/6381. Both database URLs passed existing guard plus stricter exact
  database/port/schema review. Actual databases were hanoflow and hanoflow_test,
  public schema, PostgreSQL18.7. Both contained the expected core schema and one
  successfully finished migration with matching original SQL checksum; no drift.
- Read-only inventories and per-table fingerprints recorded existing data without
  printing row contents. Both targets had zero User/Tenant/Membership/AuditEvent
  rows. Those fingerprints remained unchanged through final verification.
- Initial sandbox registry access was denied by network permissions; the approved
  network-capable execution succeeded. No dependency install-policy relaxation.

### Dependency assessment and preservation

- Assessed exact approved argon2@0.45.2 using registry metadata, integrity-matched
  tarball, declarations, upstream implementation and packaged native binaries.
  Node >=16.17 metadata and Node >=22 tested README both include Node24. N-API8
  Windows/Linux x64 binaries are bundled. ESM/native load, strict TS6, actual
  hash/verify and compiled application initialization passed on Windows x64.
  Linux CI compatibility is supported by package contents/docs, not a local run.
- Installed exact production dependency with npm install --save-exact argon2@0.45.2.
  npm warned about six uncovered dependency install hooks. No script approval,
  allowScripts edit, global protection bypass or native toolchain installation
  occurred; the bundled Windows native binary worked without the hook approval.
  If another platform needs new permissions/toolchains, stop for owner review.
- Only six package entries added: argon2 0.45.2, @phc/format 1.0.0, cross-env10.1.0,
  @epic-web/invariant1.0.0, node-gyp-build4.8.4 and nested node-addon-api8.9.2.
  Every existing lockfile version and integrity is unchanged; Prisma override
  unchanged. Added only benchmark:passwords as an npm script.
  npm also removed devOptional flags from six existing cross-spawn dependency
  entries now reachable from production cross-env; their versions/integrities
  were preserved. This expected dependency classification change was reviewed.
- npm audit before/after: 18 moderate, one high, zero critical (19 total), same
  affected packages; no new finding attributed to added packages. Audit exit1
  reflects these known findings. No unrelated remediation/version changes.

### Schema, migration and private service architecture

- PasswordCredential uses userId UUID as shared primary key/FK: a global user has
  zero or one credential without a second redundant identifier. No tenantId.
  Fields: passwordHash varchar512; passwordChangedAt/createdAt/updatedAt
  timestamptz(3), default now; Prisma maintains updatedAt. No plaintext,
  confirmation, encryption, duplicated salt/algorithm fields or public DTO.
- ON DELETE/UPDATE RESTRICT preserves existing user history/deactivation policies.
  Nonblank hash CHECK bounds minimum storage validity; service checks PHC format
  and parameters. Schema fields/relationship and limitations in PASSWORDS.md.
- Reviewed 20261126200000_password_credential adds only the credential table,
  primary key, restricted FK and nonblank CHECK in BEGIN/COMMIT. Original migration
  is byte-identical, SHA256
  2c83680416255de3c430b30238525fc9b02b4dfedf96006e245cec3ccfb93bda.
  New migration SHA256
  e431694c00462c397cb225ea0f585b67e1ff751e0c551ad6f6facc40b32e4c9c.
- Initial migrate diff --from-migrations was refused because a shadow URL was not
  configured. No shadow was created/authorized. Generated SQL instead with
  --from-schema (unchanged committed Task2.2 schema) --to-schema new schema,
  requiring no datasource. Inspected all SQL before application.
- Guarded test deployment/status/diff passed first, then all 56 real DB tests
  passed. Rechecked development target, original records/history and expected
  schema; deployed identical SQL. Both statuses up to date, diffs empty, migration
  records successfully finished. Final original record fingerprints preserved and
  credential fixture count zero in both targets. No reset, db push, extension,
  role, credential/privilege change or destructive operation.
- Non-global IdentityModule explicitly imported by AppModule exports PasswordPolicy
  and PasswordHasher only. Native engine and shared capacity are private providers.
  No extra Prisma client, speculative repository or placeholder auth module.

### Policy, upgrades, failures and resource management

- Fixed new-hash Argon2id v19, 65536 KiB, time3, parallelism1, 32-byte output,
  library-generated secure 16-byte salts, encoded PHC; async native library verify.
  No costs weakened for test/benchmark speed, no environment parameter overrides.
- Structural creation policy: 15–128 Unicode code points, max512 UTF8 bytes,
  support spaces/Unicode/password managers; reject unpaired surrogates. No trim,
  Unicode normalization, truncation, composition rules or routine rotation.
  Combining marks count individually. Verification applies only lossless UTF8 and
  a 1024-byte safety cap, allowing supported historical shorter passwords.
- Strict bounded PHC inspection precedes native work: Argon2id v19 only,
  m19456..65536/t2..3/p1, output32, salt16..32, canonical unpadded base64, maximum
  encoded length512. Unsupported/excess/malformed inputs do not reach native code.
  Historical floor follows reviewed OWASP guidance; new hashes always use65536/3/1.
- Supported historical hashes verify and flag needsUpgrade. No automatic write.
  Future compare-and-swap must match userId + previous hash (optionally updatedAt),
  discard zero-count stale rehash, and preserve passwordChangedAt. Real tests show
  timestamp separation/stale update rejection without creating a workflow.
- Distinct mismatch/invalid/unsupported results vs sanitized operational/capacity
  errors. No raw cause, password/hash in errors, logging, audit metadata or benchmark
  output. Existing filters/loggers omit bodies/variables and raw server errors;
  no complete redaction claim for authentication transports that do not exist.
- One active native operation + two FIFO waiters, 1000ms queue-wait expiry,
  controlled overflow, shared for hashing/verification; release on success/failure.
  Expiry never starts work or frees an occupied native slot. Module teardown rejects
  queued/new work; admitted native work finishes, with no fake cancellation.
  No transaction is held during hashing. Per-app limits do not replace future
  distributed/per-account abuse controls or deployment memory budgeting.

### Actual benchmark and recommendation

- npm run build then npm run benchmark:passwords succeeded. Offline Nest identity
  context, synthetic runtime input, warmup hash/verify then20 samples each.
  Windows x64 10.0.19045, Node24.22.3, npm11.19.1, Intel i7-10750H @2.60GHz,
  12 logical CPUs, 24370MiB RAM, default libuv pool4; Console Ninja present.

| Operation | Samples | Median   | p95 nearest rank | Maximum  |
| --------- | ------- | -------- | ---------------- | -------- |
| Hash      | 20      | 146.35ms | 174.27ms         | 176.57ms |
| Verify    | 20      | 146.79ms | 182.46ms         | 195.58ms |

- Four simultaneous requests: three completed, one capacity rejection,421.25ms
  total through one native slot. Unit tests independently observed max active1.
  RSS baseline102.52MiB, sampled peak165.44MiB, final101.44MiB (5ms sampling).
- Recommend implemented one-active/two-waiting as conservative initial admission:
  about64MiB active Argon2 work memory, bounded queue and observed modest latency.
  No parameter reduction justified. Small sample, sampled whole-process RSS and
  one local burst are not production capacity guarantees; load-test deployment
  hardware before increasing concurrency.

### Actual regression verification

| Command/check                                     | Result                                                       | Reported duration         |
| ------------------------------------------------- | ------------------------------------------------------------ | ------------------------- |
| Focused password unit tests                       | 3 suites,36/36 passed                                        | 3.923s                    |
| npm test (complete offline layer)                 | 16 suites,191/191 passed                                     | 11.777s                   |
| npm run test:db                                   | 3 suites,56/56 passed                                        | 5.973s                    |
| npm run test:redis                                | 1 suite,11/11 passed, normal exit with detectOpenHandles     | 60.796s                   |
| Complete total                                    | 20 suites,258/258 passed; original212 preserved,46 added     | Per-layer durations above |
| Prisma format/validate/generate                   | Passed; ignored client7.10.1 regenerated                     | —                         |
| npm run typecheck / lint / build                  | Passed                                                       | —                         |
| npm ls --all --json                               | Passed, no existing version/integrity changes                | —                         |
| npm audit before/after                            | Same19 known findings, no unrelated remediation              | —                         |
| Migration status/schema diff test and development | Up to date/empty; both reviewed SQL checksums verified       | —                         |
| Compiled production AppModule/bootstrap setup     | Initialized/listened on ephemeral loopback; normal app.close | —                         |
| Compiled REST liveness/readiness                  | 200/200, real database and development Redis up              | —                         |
| Compiled GraphQL health                           | 200, data.health.status ok                                   | —                         |
| node --check scripts/benchmark-passwords.mjs      | Passed                                                       | —                         |

New coverage:36 offline hashing/policy/capacity tests and10 real credential tests.
Existing identity catalog assertions were extended for the approved second
migration/table/check/FK/index, keeping all original cases. Native tests use actual
candidate costs. DB-error assertions retain only machine codes to avoid printing
credential arguments; fixture cleanup targets only run-owned UUIDs. No snapshots
or live credentials. Default tests require no live PostgreSQL/Redis.

Existing Redis regression observed retry gaps1012/2006ms and active shutdown29029ms.
Only isolated test Redis was restarted, then healthy identity verified. Development
PostgreSQL start time still2026-11-26T18:03:22.348485469Z; development Redis still
2026-11-26T18:03:22.110054088Z. Original bindings/volumes preserved; no development
test jobs or unrelated service changes. No CI file changes were necessary; Linux
execution/GitHub Actions were not performed by this agent.

Final npm run format:check and git diff --check passed. Temporary helpers were
removed, generated/build files remain ignored, and the staging area is empty.

### Files, manual verification and remaining requirements

- Created src/modules/identity/identity.module.ts and passwords/ configuration,
  errors, policy, PHC inspection, native engine, capacity and hashing services with
  three focused spec files; test/password-credential.database-spec.ts;
  prisma/migrations/20261126200000_password_credential/migration.sql;
  scripts/benchmark-passwords.mjs; docs/architecture/PASSWORDS.md.
- Modified schema, AppModule, identity catalog test expectations, package manifest/
  lock, README, AGENTS, IDENTITY/DATABASE/OVERVIEW architecture, TESTING and this
  progress record. Generated client/build output remain ignored. Temporary review,
  previous-schema, migration and smoke helpers removed before handoff.
- Manual commands and guarded migration instructions are in PASSWORDS.md. Start
  from existing distinct dev/test URLs; run quality gates, npm test, test:db,
  redis:test:inspect/test:redis; build then benchmark:passwords. Inspect schema/
  timestamps only, never print or export credential hashes. No Studio credential
  inspection or public password endpoint exists for manual use.
- Technical defaults beyond explicit candidate guidance: shared userId primary
  key,512-byte new/1024-byte verification bounds, strict supported historical
  PHC window, one-active/two-waiting/1s admission and controlled failure contracts.
  These do not weaken the new-hash candidate or implement a product workflow.
- Compromised/common-password screening needs an approved dataset or service with
  privacy/failure policy. It must run in future password creation/change use cases
  before hashing, separately from verification. No unapproved dependency/service
  or fake screening was added; password policy is NOT production-complete.
- Existing production GraphQL security/deployment restrictions remain unchanged.
  Future authentication still needs transport redaction, timing/abuse protections,
  sessions, safe credential persistence and conditional rehash use cases. Roles,
  ownership, onboarding, tenant context/RLS and all Task2.4 scope remain future.
- No staging, commits, pushes, merges or deployments. Recommend owner review of
  Task2.3 before separately scoping/authorizing Task2.4; Task2.4 has not started.

## Task 2.4 — Sessions and opaque token rotation (2026-11-26)

### Review, authorization and decisions

- Owner confirmed Task2.3 merge and authorized only Task2.4. Verified clean initial
  feature/session-management branch, HEAD8e9b76f (merged password credentials),
  repository root, Node24.22.3/npm11.19.1 portable executable and merged baseline.
  Read AGENTS, README, progress, identity/password/database/overview, configuration,
  Prisma service, schema/migrations, integration guards/tests, logs/errors, packages
  and CI. Existing production restrictions remain; no Task2.5 implementation.
- Both guarded actual databases verified as hanoflow/hanoflow_test, PostgreSQL18.7,
  public schema. Prior two checksums/status matched, no schema diff or conflicts.
  Existing five tables each had zero rows; count/fingerprints recorded without
  printing contents. Final fingerprints are unchanged and all new fixture rows gone.
  Additional catalog review found no unexpected public routines/domains.
- Original PG/development Redis/isolated test Redis healthy on loopback5434/6380/ 6381. Dependency tree passed. Manifest, lock and override unchanged byte-for-byte;
  no install, version/permission/toolchain/role/credential/privilege changes.
- Selected safe policy defaults beyond explicit owner detail: only IDENTITY scope,
  defer tenant/membership context and platform elevation; require ACTIVE + verified
  email; only refresh extends idle; older access remains valid until expiry or
  current user/session/context invalidation; point-in-time revoke-all serialized
  with creation. No approved lifetime default was changed.

### Schema and migration

- Session: UUIDv4/user FK, IDENTITY scope, BROWSER/MOBILE client, positive context
  version, creation/activity/idle/absolute times, paired revocation time/reason.
- AccessToken: UUIDv4/session FK, unique32-byte SHA256 digest, positive context
  version, creation/expiration. RefreshToken: UUIDv4/session FK, unique32-byte
  digest, creation/expiration/consumption, unique predecessor and same-session
  composite FK. Ten custom CHECKs cover digests/time/context/revocation/self-lineage;
  partial unique index limits each session to one unconsumed refresh. Four restricted
  FKs and fourteen new indexes including primary keys. All timestamps timestamptz3.
- Reviewed third migration 20261126210000_sessions_and_tokens generated from prior
  committed Prisma schema to new schema without datasource/shadow. Only three new
  tables, three enums and their approved constraints/indexes, wrapped BEGIN/COMMIT.
  No reset, db push, extension, privilege or destructive data operations.
- Guarded test deployment/status/diff succeeded first;36 new session cases and
  all92 DB tests passed before development migration. Rechecked development target,
  existing data/history, applied identical SQL; both targets up to date/no diff.
  Added three final real transaction/log checks afterward; final95 DB tests pass.
- Migration SHA256 values:
  - Core identity unchanged:2c83680416255de3c430b30238525fc9b02b4dfedf96006e245cec3ccfb93bda.
  - Credential unchanged:e431694c00462c397cb225ea0f585b67e1ff751e0c551ad6f6facc40b32e4c9c.
  - Sessions:e28edb10b7357897b13b13fff79af431cc3fb899d28a7d39551c89b54968a233.
- Generated Prisma7.10.1 client remains ignored. Initial strict typecheck caught
  TS6 Buffer<ArrayBufferLike> versus Prisma Bytes Uint8Array<ArrayBuffer>; fixed
  with explicitly allocated Uint8Array copies, no unchecked casts or dependency
  changes. Intermittent sandbox launcher failure required read-only/network-capable
  execution; no system configuration change.

### Internal architecture and guarantees

- Non-global SessionsModule imports DatabaseModule/AuditModule, exports only
  SessionsService; AppModule imports it. Private TokenSecrets/persistence helpers;
  no Identity/Sessions cycle or feature-created Prisma client. AuditModule owns
  a small typed transactional SessionAuditWriter, no generic administration API.
- Tokens:32 secure random bytes, canonical Base64URL43 + hfa_/hfr_ purpose prefix,
  SHA256 binary32 digest only. Malformed/noncanonical/wrong-purpose tokens rejected
  before DB work. Raw secrets returned only in committed internal issuance results;
  no token/digest logs, audit metadata, snapshots or public DTOs.
- Browser10min access/30min idle/12h absolute; mobile10min/7d/30d. Fixed validated
  profiles, no caller/environment durations. Refresh clips access/refresh/idle to
  unchanged absolute lifetime. Access validation has no activity/audit writes.
  Expired means database now >= boundary; database clock sampled after locks and
  truncated to milliseconds, avoiding stale transaction-start/client time.
- Establishment accepts only an internal trusted AuthenticatedIdentity contract,
  not proof derived from a request ID. Current user rechecked under lock. Session,
  digests and safe audit are atomic. Future Auth must actually authenticate and
  authorize callers before constructing this contract; no login orchestration.
- Access validation returns only user/session/IDENTITY/contextVersion after current
  eligibility, revocation, token/idle/absolute expiry and version checks. No tenant
  authorization/Redis authority or cached user-state claim.
- Lock order User -> Session -> RefreshToken; lifecycle writes FOR UPDATE,
  validation FOR SHARE, revoke-all Session IDs sorted. Establishment uses same User
  lock, so creation before revoke-all is included, creation afterward survives.
  All future writers must preserve this order. Same-user lifecycle writes serialize
  conservatively; independent users progress separately. No local mutex/retry loop.
- Interactive READ COMMITTED maxWait1s/timeout5s, SET LOCAL lock_timeout750ms;
  existing pool5/connection2s/statement2s/query3s unchanged. Native password work,
  external I/O or user waits are not inside production session transactions.
- Refresh rechecks under lock, consumes once, creates one successor/access token,
  updates activity and audits atomically. Known consumed token on relevant session
  commits revocation+DENIED audit before returning replay, never throws inside the
  transaction to roll security state back. Failure/ambiguous commit yields only
  sanitized operational error, no raw result and no automatic retry.
- Strict duplicate refresh/lost-response retry revokes the winner's credentials;
  client single-flight refresh and safe reauthentication are future requirements.
  Expired/already revoked session is invalid without repeated audit; expired old
  consumed token still causes replay revocation if session remains relevant.
  Unknown random tokens cannot revoke unrelated sessions or create audit floods.
- Single/all-user revocation is durable/idempotent and preserves other users and
  sessions. No claim to cancel already authorized/executing work. Future sensitive
  operations must revalidate authorization transactionally with business writes.
- Audit events:established/rotated/revoked/revoked_all/refresh_replay. Only fixed
  client/count metadata, safe target/correlation UUIDs, no secrets. Replay uses a
  null system actor because a consumed token does not authenticate its presenter;
  authenticated operations reference the user actor. This attribution was corrected
  during final review and full offline/database regressions rerun afterward.

### Actual verification

| Command/check                                     | Result                                                   | Reported test duration    |
| ------------------------------------------------- | -------------------------------------------------------- | ------------------------- |
| Focused token/policy tests                        | 2 suites,23/23 passed                                    | 1.133s                    |
| npm test, final complete offline layer            | 19 suites,218/218 passed                                 | 14.491s                   |
| npm run test:db, final full real PostgreSQL       | 4 suites,95/95 passed                                    | 10.866s                   |
| npm run test:redis                                | 1 suite,11/11 passed, normal exit with detectOpenHandles | 66.352s                   |
| Complete total                                    | 24 suites,324/324; original258 retained,66 added         | Per-layer durations above |
| Prisma format/validate/generate                   | Passed; client7.10.1                                     | —                         |
| TypeScript/ESLint/production build                | Passed                                                   | —                         |
| Dependency tree                                   | Passed; package/lock/override unchanged                  | —                         |
| Test/development migration status and schema diff | Up to date/empty; prior checksums preserved              | —                         |
| Compiled production startup/shutdown              | Normal init/listen on ephemeral loopback/app.close       | —                         |
| Compiled REST liveness/readiness                  | 200/200 with real PG/development Redis                   | —                         |
| Compiled GraphQL health                           | 200,data.health.status ok                                | —                         |

27 new offline tests cover token entropy/format/digests/purpose, policy boundaries
and safe transaction errors.39 new real tests cover establishment/current state,
expiry/context, digest-only persistence, SQL constraints, lineage, exact successor,
rollback, safe logs/audit, actual multi-pool concurrency, durable replay and
revocation/revoke-all races. Existing catalog tests extend all prior assertions
for the three new tables/indexes/checks/FKs/migration, preserving original coverage.

Independent real Nest application pools verified distinct PostgreSQL backend PIDs.
Simultaneous refreshes gave exactly one issued/one replay, one successor, durable
revocation visible from the other connection and invalid winner credentials.
Refresh-vs-revoke left tokens invalid; concurrent revoke wrote one event; separate
users rotated successfully; revoke-all/creation matched documented lock ordering.
Test-only gated audit proved credentials were withheld until real commit and
uncommitted rotation invisible elsewhere. A held User lock proved750ms contention
failure stayed bounded and left refresh consumption unchanged.

An expanded run initially passed94/95 because a synthetic duplicate fixture used
host consumedAt before PostgreSQL's default createdAt, hitting the timestamp CHECK
instead of uniqueness. Fixed fixture to use the same database timestamp for both,
then full95/95 passed (11.918s), followed by the final audit-attribution regression
run above. Production state transitions already used consistent database time.
No raw credential diagnostics were emitted. Fixture cleanup uses only owned user/
session UUIDs and exact correlation IDs, including null-actor replay audits.

Redis regression retry gaps1033/2025ms, active shutdown29024ms; only verified test
Redis restarted and restored healthy. Development PG start still
2026-11-26T18:03:22.348485469Z and development Redis still
2026-11-26T18:03:22.110054088Z, original loopback5434/6380 bindings and volumes intact.
No development test jobs or unrelated service changes. Test Redis remains healthy
on6381, preserving marker/container/volume identity.

Final `npm run format:check` and `git diff --check` passed. Temporary helpers are
removed, generated/build artifacts remain ignored, and the staging area is empty.

### Files, limitations and handoff

- Created modules/sessions policy, token utility, SessionsService/SessionsModule and
  three offline specs; modules/audit AuditModule/SessionAuditWriter;
  test/sessions.database-spec.ts; third migration; architecture/SESSIONS.md.
- Modified schema, AppModule, identity catalog test expectations, README, AGENTS,
  IDENTITY/PASSWORDS/DATABASE/OVERVIEW architecture, TESTING and this progress file.
  Temporary migration/previous-schema/review/smoke helpers removed before handoff.
  Generated/build output ignored. No dependency/script/override/CI/Compose/guard
  change; GitHub Actions was not executed by this agent.
- SESSIONS.md documents fields/ER diagram, SQL-only versus service-enforced rules,
  lock/time/resource semantics, trusted Auth boundary, audit/replay/lost response,
  manual verification commands and production limits. No public manual token flow
  exists; use synthetic tests, never dump bearer tokens/digests through tools.
- Remaining work: public authentication/trusted caller construction, reviewed
  transport/guards/cookies/CSRF/client single-flight, abuse controls, compromised
  password screening, retention/cleanup, monitoring/capacity, tenant authorization/
  RLS and existing production advisory. No database audit immutability claim.
- No staging, commits, pushes, merges or deployments. Owner review of Task2.4 and
  explicit separate scope/approval for Task2.5 are required; Task2.5 not started.

## Task 2.5 — RBAC and trusted tenant context (2026-11-26)

### Authorization and independently verified preconditions

- Initial review correctly stopped: feature/rbac-tenant-context then lacked the
  merged Task2.4 files while both databases had its migration. Owner synchronized
  main/feature branches. This run independently verified clean initial feature
  branch at4554562, complete Task2.4 source/docs/three migrations, correct repository,
  Node24.22.3/npm11.19.1 executable C:\dev-tools\node24\node.exe, healthy original
  PG/development Redis/isolated Redis and unchanged dependency safeguards.
- Owner explicitly selected and retained BOTH current access and refresh tokens
  belonging to the same eligible session/current context for tenant transitions.
- Read/reviewed AGENTS, README, progress, identity/password/session/database/overview,
  schema/history, tests/guards, transaction pool, session/audit modules, configuration,
  logging/errors, manifest/lock and CI. No new dependency or installation permissions.
- Actual guarded hanoflow_test/hanoflow databases: public schema, same expected user,
  all three original migration checksums/status match files, no Prisma schema diff.
  All eight existing tables had zero rows. In particular no existing tenant needed
  unapproved role provisioning or ownership remediation. Recorded fingerprints
  without printing row contents. Original infrastructure loopback5434/6380/6381.
- Independently ran original324 tests BEFORE implementation:
  offline218/19 suites14.575s; PostgreSQL95/4 suites13.095s;
  Redis11/1 suite71.552s. Dependency tree passed. No remaining baseline mismatch.

### Schema, catalog and selected technical defaults

- Added tenant-owned Role, closed system Permission, retained MembershipRole
  intervals and RolePermission. Native UUIDv4, timestamptz3, explicit restricted
  FKs. Role code is a predefined enum, display name is not authority, version fixed1.
  Codes unique per tenant and composite tenant/id keys support scoped references.
- Permission codes: tenant.memberships.read, tenant.memberships.manage,
  tenant.roles.read, tenant.roles.assign, tenant.ownership.manage. Scope TENANT only,
  closed catalog CHECK and scope-compatible composite mapping FK. No wildcard,
  operational, platform or financial permission is active.
- OWNER gets all five; ADMIN first four; DISPATCHER, WAREHOUSE_OPERATOR,
  FINANCE_OFFICER, COURIER and MERCHANT get none. Exact semantics/matrix are in
  AUTHORIZATION.md. Authority requires actual DB mappings intersected with the
  immutable compiled ceiling, never a label alone. This prevents injected ADMIN
  ownership mappings from escalating rights. Unknown permissions default-deny.
- MembershipRole retains grant/removal times and actors; partial unique active
  key prevents duplicates; reassignment creates a new row. Composite keys reject
  cross-tenant membership/role/mapping links. Owner role cannot be INACTIVE even
  for pending tenants, a conservative technical default. No custom role API.
- Sessions gain TENANT scope and paired nullable tenant/member references, with
  (tenantId,membershipId,userId) FK matching Membership. Existing IDENTITY sessions
  remain null/unbound. RefreshToken gains positive contextVersion backfilled from
  Session. No platform scope, token purpose or lifetime weakening.

### Internal services and runtime trust

- Non-global AuthorizationModule -> SessionsModule/DatabaseModule/AuditModule;
  Sessions has no Authorization dependency. Exports AuthorizationService and the
  separate bootstrap-only RoleProvisioner. Added narrow TenantAuditWriter to Audit.
  No public controller/resolver/guard, extra Prisma client or placeholder module.
- ProvisionIn is a caller-owned trusted onboarding/bootstrap transaction, not
  normal administration. It validates IDs, bounds locks, verifies catalog/mappings,
  creates missing roles only for PENDING tenants, returns0 on matching repeat,
  never silently overwrites drift, and sanitizes errors without raw causes.
  Seeds no user/company/owner or business record on startup. Future onboarding must
  create tenant/member/owner and activate atomically with the invariant check.
- Trusted context resolves only from current validated TENANT access credentials.
  Requested tenant is an untrusted selector matched to the session/membership.
  Frozen context/permissions use private runtime WeakMap proof, so copies, arbitrary
  actor IDs and submitted permission arrays fail. Its private access credential
  never becomes an enumerable field, stored record or audit/log value.
- Resolve/check/require/set checks reread current database state, reject ineligible
  user/member/tenant/roles and stale/revoked/expired sessions. Snapshot permissions
  are informational only. Explicit all/any semantics reject empty, unknown and
  malformed requirements. Expected resource tenant must match the context.
  requireIn composes current RBAC and future resource predicates/writes in one tx.
- Role changes revalidate actor authority inside their transaction. Delegation
  requires the relevant assignment/ownership power and every target-template
  permission. ADMIN cannot manage OWNER. All self-assignment denied; authorized
  demotion/removal permitted only when ownership remains valid. New grants require
  eligible ACTIVE/verified target users and ACTIVE membership/role.
- Authorized repeated grants/missing removals are unchanged, without duplicate
  history/audit. Membership status changes affect only this tenant's Membership,
  never User. Removal closes grants; reactivation reuses the membership and clears
  removedAt without restoring removed grants. Suspension retains assignments but
  current eligibility blocks their use. Reactivation may restore an unexpired,
  unrevoked session; revocation remains a separate security operation.

### Owner invariant, context rotation and concurrency

- Eligible owner: ACTIVE verified User, ACTIVE Membership, unremoved OWNER grant,
  ACTIVE version1 role with ownership.manage mapping. Active tenants retain at
  least one across every supported assignment/removal/status mutation. Tenant
  write lock serializes owner counts. Rejections throw inside the transaction to
  roll back state/history/audit. Multiple owners supported; pending bootstrap distinct.
- Future global user suspension/deactivation/email changes must lock user and every
  affected tenant in stable order, re-evaluate proposed eligibility and assert
  invariants before commit. Future tenant activation/role semantics must integrate
  the same guard. No global lifecycle workflows or universal SQL-admin guarantee.
- Extended lock order User -> Session -> sorted Tenant -> Membership -> Refresh.
  Mutations acquire tenant FOR UPDATE immediately during validation, avoiding
  shared-to-exclusive upgrade deadlocks. READ COMMITTED/maxWait1s/timeout5s/local
  lock_timeout750ms and original pool5/statement2s/query3s preserved. No local mutex,
  unbounded waiting, unrelated external work or automatic ambiguous-outcome retry.
- Both-credential context transition transaction verifies same session/current
  context, user/tenant/member eligibility and expiry; consumes old refresh, increments
  version, binds context, issues new credentials and audits before commit/return.
  Absolute lifetime unchanged. Old access invalid; consumed refresh retains replay
  revocation, unconsumed stale-version refresh cannot restore a context.
- Duplicate context transitions or transition versus refresh yield one issuance
  followed by strict replay revocation of all session credentials. No grace window.
  Mismatched session pairs fail without unrelated revocation. Clients must
  single-flight refresh/context selection and reauthenticate on lost/ambiguous
  responses. Context/role revocation does not cancel already executing business work.

### Migration and actual verification

- Fourth migration20261126220000_rbac_tenant_context: four tables, three new enums,
  added TENANT label, scoped session references/refresh version, nine restricted FKs,
  fifteen indexes including PKs and seven SQL-only CHECKs. Five system Permission
  rows only; no tenant/owner seeding. Reviewed generated old/new-schema diff plus
  custom SQL in BEGIN/COMMIT; text scope CHECK avoids unsafe new enum literal use.
- Guarded test deploy/status/diff passed. Original95 DB tests passed against the
  new schema first; expanded142/5 suites passed before development migration.
  Rechecked development fingerprints/target/history, deployed identical SQL;
  both databases up to date, schema diffs empty. Final old-table fingerprints
  preserved, tenant/user/session fixtures gone, system catalog retained.
- Original checksums unchanged:
  core2c83680416255de3c430b30238525fc9b02b4dfedf96006e245cec3ccfb93bda;
  credential e431694c00462c397cb225ea0f585b67e1ff751e0c551ad6f6facc40b32e4c9c;
  session e28edb10b7357897b13b13fff79af431cc3fb899d28a7d39551c89b54968a233.
  New fourth checksum e05e79a1ebda21adffce1e489fa2e5a1ec0f58c10f60647725c93be0283a72bc.

| Final command/check                        | Actual result                                       | Reported test duration    |
| ------------------------------------------ | --------------------------------------------------- | ------------------------- |
| npm test                                   | 20 suites,235/235 passed                            | 26.427s                   |
| npm run test:db                            | 5 suites,142/142 passed                             | 38.829s                   |
| npm run test:redis                         | 1 suite,11/11 passed, normal detectOpenHandles exit | 76.561s                   |
| Complete total                             | 26 suites,388/388; original324 retained,64 added    | Per-layer durations above |
| Prisma format/validate/generate            | Passed; ignored client7.10.1 regenerated            | —                         |
| TypeScript/ESLint/build                    | Passed                                              | —                         |
| Dependency tree and manifest/lock/override | Consistent; dependency files unchanged              | —                         |
| Test/development migration status/diff     | Up to date/empty; previous SQL unchanged            | —                         |

17 offline catalog/default-deny cases and47 real PostgreSQL cases added. Existing
catalog tests retain all prior assertions and extend tables/checks/FKs/indexes and
fourth checksum; use explicit C ordering for deterministic names. Real cases cover
runtime forgeries, current eligibility, unknown/empty permissions, scoped keys,
history/idempotence, provisioning drift, delegation, expiry/context invalidation,
both credential pairing, rollback, owner protection and actual multi-pool races.
An initial unused test import caused lint failure and was removed; final gates pass.

Independent application pools verified different backend PIDs. Two owner removals
and removal-vs-suspension each produced changed/denied, preserving one eligible
owner. Assignment/removal races left no surviving grant for a removed membership;
actor authority was rechecked after waiting. Tenant transitions/refresh produced
issued/replay and durable revocation. Tenant contention failed within budget,
and unrelated tenant operations succeeded. No mocked transaction substitute.

Redis final observed retry gaps1021/2034ms; active shutdown29022ms. Only verified
test Redis restarted; development PG/Redis start times/bindings/volumes preserved.
Original starts remain2026-11-26T18:03:22.348485469Z and
2026-11-26T18:03:22.110054088Z. Test Redis remains healthy on6381 with its marker.

Compiled production AppModule initialized/listened on ephemeral loopback and closed
normally. REST liveness/readiness returned200/200 with real PostgreSQL/development
Redis; GraphQL health returned200,data.health.status ok. Final format:check and
git diff --check passed. Temporary helpers removed, generated/build artifacts
ignored, staging area empty. Dependency/CI/Compose/guards and all prior SQL files
remain unchanged.

### Audit, files, limitations and handoff

- Tenant-scoped provisioning/role/ownership/member/context events commit with
  successful changes. Metadata only fixed role/status/count, actor from verified
  context, bootstrap null system actor, valid correlation and scoped target IDs.
  Denied/random attempts create no unbounded audit stream; replay's required
  revocation/audit still commits before failure. No secrets/digests/request bodies,
  unrelated tenant context or audit immutability claim.
- Created authorization module/service/catalog/provisioner and catalog spec;
  audit/tenant-audit.writer.ts; test/authorization.database-spec.ts; fourth migration;
  architecture/AUTHORIZATION.md. Modified schema, AppModule, SessionsService,
  AuditModule, existing catalog tests, README/AGENTS, identity/password/session/
  database/overview/testing docs and this record. Temporary safety/schema/smoke
  helpers removed; generated/build files stay ignored.
- No manifest/lock/override, dependency version, CI job, Compose, target-guard or
  existing migration change. No GitHub Actions run by this agent. No reset, shadow
  DB, extension, new credential/privilege, platform role or RLS policy.
- Manual commands and exact role matrix, schemas/ER diagram, module graph,
  transaction contracts and future resource-policy boundaries are in AUTHORIZATION.md.
  Focused real test command: npm run test:db -- --testPathPatterns=authorization.database-spec.
  Never dump credentials/private proof state or manually bootstrap development owners.
- Remaining: Task2.6 RLS, public Auth/guards/transports, global owner-lifecycle
  integration, resource-level policies, client single-flight, compromised-password
  screening, audit/assignment retention, operational capacity and existing
  production advisory. RBAC does not grant merchant-wide shipments, unassigned
  courier deliveries, warehouse/financial access or state-transition authority.
- No staging, commits, pushes, merges or deployment by this agent. Owner review
  and explicit approval required before Task2.6; Task2.6 has not started.
