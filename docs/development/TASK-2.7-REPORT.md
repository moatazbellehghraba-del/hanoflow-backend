# Task 2.7 implementation and verification report

Implementation completed on 2026-12-01; locally accepted on 2026-12-02. GitHub CI
and merge remain pending; the approved duplicate CI correction is locally validated.
Current [acceptance, cleanup and integration report](TASK-2.7-FINAL-AUTOMATED-REPORT.md)
includes the approved 35-assertion real-browser result. Earlier implementation
checkpoint statements below are historical. Branch
`feature/authentication-api`, HEAD `7cd0a9e496067a74a1daf863d080e8819e9fa008`.
Changes remain unstaged and uncommitted. No push, merge, deployment or Task 2.8.

## Recovery and completed work

The interrupted implementation was preserved. Recovery independently verified
portable Node 24.22.3/npm 11.19.1, repository identity, existing changes, actual
PostgreSQL identities, five development/six test migrations, historical checksums,
original records, schemas, role attributes/effective privileges, and the three
healthy loopback-bound containers. The accepted indexed lookup, sixth migration,
session expiry correction and thirteen credential-security integration tests were
already present. Auth/transport/guard/rate-limit implementation was incomplete.
See TASK-2.7-RESUME-PREFLIGHT.json for that checkpoint.

This execution completed the non-global AuthModule, nine REST handlers, protected
GraphQL queries, trusted proof paths, browser/native transports, CSRF/CORS, default
authentication guards, Redis admission, audit composition, secret-safe errors and
logging, configuration, real authentication tests, manual fixture tools, CI and
documentation. It corrected SQL trim parameterization, the main HTTP server type
check, cold concurrent Redis connection admission, runtime configuration, and
legacy negative-test adapters without weakening their assertions. Final native
login/refresh reject extraneous bearer credentials before mutation.

## Indexed lookup exception and migration

Exact migration: `20261127220000_authentication_credential_access`.

SHA-256:
`4195005e74266e1c8dcba92dbdcce8c45623be39e0f23d7b4f88fe901bca74a9`.

The original hidden-column approach failed its performance gate; its SQL/probe
artifacts remain historical evidence. The separately approved exception is only
`hf_security.find_login_user_id(text) RETURNS uuid`, owned by
`hanoflow_migrator`. It has a fixed trusted search_path, qualified dependencies,
restricted EXECUTE, STABLE/STRICT read-only SQL and a narrow owner RLS policy.
The migrator remains subject to FORCE RLS. No runtime email-column grant,
hash/timestamp write, extra privileged role or privileged application client was
introduced. Scoped invoker credential reads/locking and an immutable userId trigger
complete the follow-up path. A selected UUID never authenticates a caller.

The source-pinned verifier checks exact function definition/attributes/owner/path,
ACLs/effective execution, invoker dependencies, five associated policies, the full
runtime column grant matrix and trigger. It rejects every other effective
executable SECURITY DEFINER across all schemas and fails closed on drift.

The final rollback-only applied-migration regression used 20,000 credential rows
and 20,002 User rows including Unicode and an unreferenced user. Actual restricted
runtime calls, captured Prisma queries and nested auto_explain plans demonstrated:

- First, last, missing, Unicode and eight repeated prepared lookups used
  `User_canonicalEmail_key`, C collation/text_ops, a selective Index Cond, one loop,
  zero rows removed by filtering and small buffer counts. Follow-up/lock queries
  used the User and PasswordCredential primary keys.
- First/last/missing/Unicode wall measurements were approximately
  2.838/1.642/2.118/1.780 ms; repeated prepared calls were 1.244–2.396 ms.
  These are local diagnostic measurements, not production latency guarantees;
  complete application-plan measurements include diagnostic overhead.
- FORCE RLS, missing/malformed/oversized context, immutable identifiers, pooled
  backend cleanup, lookup-to-session visibility removal, temporary-object
  shadowing and verifier tampering checks passed.
- All probe data/DDL/context rolled back; independent connections confirmed
  baseline restoration. No extension, server-wide setting or diagnostic grant was
  installed. Diagnostics were local to the isolated test backend.

See TASK-2.7-INDEXED-CREDENTIAL-PROBE.json for the original accepted exception probe
and TASK-2.7-APPLIED-LOOKUP-REGRESSION.json for the fresh regression.

Only after the complete test/negative-contract/bootstrap/lookup acceptance gate
passed was development independently reverified and the exact sixth migration
applied with the controlled migration identity. TASK-2.7-PRE-DEVELOPMENT.json records
the five/six state; TASK-2.7-VERIFICATION.json records the final six/six state.
No historical migration was edited, database reset, db push or volume deletion used.

## API and security behavior

Detailed DTOs, statuses, headers, configuration, failure modes and examples are in
[AUTHENTICATION.md](../architecture/AUTHENTICATION.md).

Base `/api/v1/auth`:

| Method/path         | Contract                                                                 |
| ------------------- | ------------------------------------------------------------------------ |
| POST login          | email/password; creates an IDENTITY session                              |
| POST refresh        | browser cookies or native refreshToken; atomic rotation                  |
| POST logout         | valid access or current unconsumed refresh proof; otherwise cleanup only |
| POST logout-all     | current access; serialized own-session revocation                        |
| GET me              | current safe identity/session/selected tenant                            |
| GET memberships     | current access; own eligible memberships, cursor, limit 50               |
| POST select-tenant  | both current credentials, expected tenant/context; rotate/version        |
| GET sessions        | current access; at most 50 own active eligible sessions                  |
| DELETE sessions/:id | current access; own target, 404 unknown/foreign                          |

GraphQL `/graphql` exposes protected `me` and `myMemberships(cursor)` using the
same services/proof boundary. Existing health stays public. Unknown handlers and
nested GraphQL resolvers require authentication by default; future business APIs
still require current resource/RBAC checks. No registration, recovery, onboarding,
verification or business feature was added.

Browser mode uses host-only HttpOnly Secure SameSite=Lax `__Host-` cookies,
Path=/, no Domain and no JSON tokens. Only explicitly enabled loopback development
uses separate non-Secure development cookies. Native mode uses bearer access and
body refresh, with JSON issuance, and rejects Cookie/Origin/Sec-Fetch indicators.
Native login/refresh omit Authorization. Duplicate/mixed/noncanonical credentials
are rejected. Both modes enforce stored client kind. Browser mutations require
exact approved Origin, JSON object and CSRF header. CORS is exact allowlist with
credentials; trusted proxies are explicit CIDRs, empty by default. Actual socket
and host checks constrain the development HTTP exception. Auth/GraphQL responses
are no-store. Failed 401 exchanges never clear newer cookies; successful explicit
logout clears matching attributes. Inputs/log paths/errors are sanitized.

Login uses PostgreSQL canonicalization, indexed selection and a private snapshot;
Argon2 verification runs outside transactions. A final User UPDATE/credential SHARE
lock revalidates exact hash, passwordChangedAt, updatedAt, canonical binding and
ACTIVE/verified eligibility, clears lookup context and establishes session/audit
atomically. Tokens are delivered only after commit. No automatic rehash or
ambiguous credential retry occurs. Login input is bounded to 1024 UTF-8 bytes;
the unchanged Argon2id cost/admission and real dummy verification remain enforced.
At most three admitted login operations retain state. Failure delay has a
250 ms + 0–25 ms target after expensive/locked work, with cancellation; actual work
may exceed it and measurements do not prove timing indistinguishability.

Only successful refresh extends persisted idle. Selection preserves persisted
idle/absolute expiry and lastActivityAt while rotating both credentials and
incrementing contextVersion. Issuance clips to persisted limits. Both credentials
must belong to the same eligible session/current context. Expected mismatch is
409 without consuming a fresh refresh; admitted consumed replay takes priority,
commits revocation/audit, then returns 401. Absolute expiry never extends.
Client coordination must single-flight all credential mutations across tabs.

## Distributed admission and reliability

A separately owned private Redis client has finite connect/command deadlines,
no offline buffering/replay, bounded reconnect delay and no ambiguous EVAL retry.
It does not reuse the readiness or BullMQ clients. Atomic fixed-window Lua uses
Redis TIME, absolute PXAT expiry, HMAC/domain-separated keys, bounded expired
bookkeeping cleanup and a 10,000-key cap including its tracker. Raw identifiers,
IPs, tokens and digests are absent from keys/logs. Shared instances require the
same key, namespace and thresholds; key rotation needs coordinated review.

Limits: login IP 30/5 min and 300/hour, account 10/15 min, pair 5/15 min;
refresh IP 60/min and session 10/min; selection IP 30/min and session 6/min;
reads IP 120/min and session 60/min; revocation IP 30/min and session 10/min.
Explicit denial returns 429/Retry-After and is never reclassified as an outage.
Issuers fail closed on control failure/capacity; PostgreSQL-validated reads and
protective revocations may proceed when admission infrastructure fails. Redis is
never session authority. Liveness remains dependency-free, readiness reports safe
503, recovery is bounded and ordinary Redis loss does not crash the process.

## Verification

All 420 original baseline test intents were retained. Prior health/GraphQL tests
use a guard override only for synthetic parser/cost/error fixtures; the new real
suite exercises the actual complete guard and application module.

| Layer               | Tests | Suites | Jest duration |
| ------------------- | ----: | -----: | ------------: |
| Offline             |   274 |     23 |      15.876 s |
| Real PostgreSQL     |   181 |      7 |      44.290 s |
| Real Redis/BullMQ   |    11 |      1 |      67.762 s |
| Real authentication |    30 |      1 |      55.209 s |

The initial complete gate passed 495 tests, including 29 authentication tests.
After the final native issuer contract check, the affected authentication suite
was rerun; the final aggregate is 496 tests across 32 suites. The unrelated
three suites retain their completed gate results. Exact command wall durations
and the original gate are retained in TASK-2.7-ACCEPTANCE.json, with supplemental
final verification recorded separately in that artifact.

Coverage includes actual-role lookup isolation, credential/account mutation races,
transport/cookie/CSRF/CORS behavior, strict simultaneous replay, expected mismatch,
selection expiry, ownership, logout-all creation concurrency, nested GraphQL guard,
secret redaction, input/admission bounds, two-instance rate atomicity, key cap,
Redis TIME expiry, guarded outage/recovery and failure timing measurements.
Only the verified marked Redis test container was restarted; all run-owned
fixtures/prefixes were cleaned and natural shutdown completed without forced exit.

Prisma validation/generation, typecheck, ESLint, formatting and production build
passed. Twenty runtime-verifier negative cases passed with positive controls
before/after rollback faults; privileged owner identity was rejected. Controlled
bootstrap idempotence/catalog-drift checks passed and cleaned their fixtures.
Compiled runtime smoke passed for healthy runtime, unavailable PostgreSQL
(live/unready), protected REST/GraphQL default denial and wrong-identity rejection.
Compiled manual fixture/native/browser-cookie smoke passed, including natural
close (~50.6 ms) and complete manifest-owned cleanup. GitHub Actions and an actual
interactive production TLS browser session were not run.

Final security verification confirms actual runtime login/session identity in
both databases, all six checksums, original records (five Permission rows, zero
other original application rows), all twelve ENABLE/FORCE RLS tables, approved
ownership/grants/memberships only, exactly one runtime-executable definer, no
fixture CONNECT to development (actual new connection denied), and all three
healthy loopback containers with preserved IDs/volumes/development start times.

## Files, configuration, tooling and CI

Main additions: `src/modules/auth/*`, `src/config/auth.config.ts` and tests,
`src/common/http/safe-request-path.ts`, database `auth-lookup-contract.ts` and
`auth-lookup-manifest.ts`, Redis `auth-rate.service.ts` and tests, migration six,
`jest.auth.config.mjs`, `test/setup-auth-env.ts`, `test/authentication.auth-spec.ts`
and `test/auth-lookup.database-spec.ts`.

Existing application setup, main/AppModule, exception filtering, GraphQL setup,
request metadata, environment validation, database context/runtime verifier,
SessionsService and AuthorizationService were integrated. Existing regression
fixtures/assertions were updated only for the approved capability/new guard.

Tools added: `auth-credential-probe.mjs`, `auth-indexed-credential-probe.mjs`,
`auth-security-verify.mjs`, `auth-fixture.mjs`, `auth-test-server.mjs`,
`auth-ci-prepare.mjs`. Negative-contract and compiled smoke scripts were extended.
Evidence is retained under `docs/development/TASK-2.7-*`; current auth architecture,
README, AGENTS, TESTING, PROGRESS and architecture cross-references were updated.
The independently appearing root PROJECT_ROADMAP.md received formatting only:
parsed Markdown content was verified unchanged; its location/status/checkboxes
were preserved.

No package was installed, dependency version changed or lockfile altered.
The sole package.json change is `test:auth`. Ignored runtime configuration gained
validated AUTH_PUBLIC_API_ORIGIN, AUTH_ALLOWED_BROWSER_ORIGINS,
AUTH_TRUSTED_PROXY_CIDRS, AUTH_RATE_HMAC_KEY and AUTH_DEV_ALLOW_HTTP settings.
Development/test keys are independent random values and were not exposed.
Original Compose/admin settings and PostgreSQL/Redis volumes were preserved.

CI retains existing resource limits, protected install behavior and database/Redis
checks, adding guarded test auth configuration, isolated Redis, real auth suite,
applied lookup regression and conditional cleanup. No production diagnostic
mutation or permanent test user exists. CI execution awaits an authorized push.

## Manual acceptance and cleanup

Use the exact guarded steps in
[AUTHENTICATION.md: manual acceptance](../architecture/AUTHENTICATION.md#temporary-manual-acceptance).
With portable Node on process-local PATH and existing guarded services healthy:

```powershell
npm run build
node scripts/auth-fixture.mjs create
node scripts/auth-test-server.mjs
# After manual checks, stop this owned server with Ctrl+C.
node scripts/auth-fixture.mjs cleanup
```

Creation prompts invisibly for a temporary password (or accepts bounded UTF-8
stdin); never pass it in command arguments. The tool creates only isolated-test
accounts/tenants, records owned identifiers in an ignored manifest and refuses
unrelated targets. The server reads restricted test runtime settings only and
binds loopback:3000. Cleanup validates ownership and removes only manifest/run-owned
records/keys; interrupted creation can be safely cleaned. No fixture remains from
the automated compiled smoke.

Postman: `http://localhost:3000/api/v1/auth`, JSON and
`X-HanoFlow-Client: native`; login with the displayed fixture email and temporary
password, omit Authorization. Use current access as Bearer for reads. Refresh with
`{ "refreshToken": "<current refresh>" }`, no bearer. Select using both current
credentials plus expected tenant/context headers; replace both after rotation.
Logout-all/DELETE use `{}`. Verify replay revokes, mismatch does not consume,
foreign ownership gives 404 and no response exposes hashes/digests. Never export
secret-bearing collections, environments, HAR or screenshots.

For browser acceptance, use a blank local page served at the approved
`http://localhost:5173` origin, browser mode, JSON, documented CSRF header and
`credentials: 'include'`. Type the temporary password into a password input;
inspect HttpOnly host-only Lax development cookies, no JSON tokens/no-store,
rejected missing-CSRF/unapproved origins/native-browser presentations and protected
queries. Postman alone cannot establish browser CORS/SameSite enforcement.
Production Secure/__Host cookie formatting and clear attributes are tested offline;
real HTTPS/proxy/browser behavior awaits the approved hosting topology. See the
architecture document for complete headers, request sequence and cleanup recovery.

## Limits and next boundary

Local acceptance is approved, including local real-browser verification. GitHub CI
and merge remain outstanding; the duplicate auth_redis block has been removed
under approval and locally validated. Production HTTPS/TLS verification remains outstanding. Deployment remains
restricted by the existing GraphQL Tools advisory, compromised-password screening,
approved hosting/TLS/proxy topology, client mutation coordination, retention and
future resource/tenant/abuse review. Local measurements are not a load test or
security/timing certification. Custom-setting RLS assumes trusted runtime SQL;
arbitrary runtime/database compromise is outside its documented threat model.

No production account, default administrator, migration rewrite, reset, new role,
privileged runtime client or speculative business feature was introduced. This is
implementation/local acceptance, not merge or production certification. Await Git approval;
Task 2.8 has not begun.

## Changed-file inventory

Tracked modifications and untracked deliverables at final review:

- `.github/workflows/ci.yml`
- `AGENTS.md`
- `docs/architecture/API.md`
- `docs/architecture/AUTHENTICATION.md`
- `docs/architecture/AUTHORIZATION.md`
- `docs/architecture/DATABASE.md`
- `docs/architecture/IDENTITY.md`
- `docs/architecture/OVERVIEW.md`
- `docs/architecture/PASSWORDS.md`
- `docs/architecture/REDIS.md`
- `docs/architecture/RLS.md`
- `docs/architecture/SESSIONS.md`
- `docs/development/PROGRESS.md`
- `docs/development/TASK-2.7-ACCEPTANCE.json`
- `docs/development/TASK-2.7-APPLIED-LOOKUP-REGRESSION.json`
- `docs/development/TASK-2.7-AUTH-MEASUREMENTS.json`
- `docs/development/TASK-2.7-CREDENTIAL-CANDIDATE.sql`
- `docs/development/TASK-2.7-CREDENTIAL-PROBE.json`
- `docs/development/TASK-2.7-INDEXED-CREDENTIAL-CANDIDATE.sql`
- `docs/development/TASK-2.7-INDEXED-CREDENTIAL-PROBE.json`
- `docs/development/TASK-2.7-LOOKUP-EXCEPTION-DESIGN.md`
- `docs/development/TASK-2.7-MANUAL-TOOL-SMOKE.json`
- `docs/development/TASK-2.7-PRE-DEVELOPMENT.json`
- `docs/development/TASK-2.7-REPORT.md`
- `docs/development/TASK-2.7-RESUME-PREFLIGHT.json`
- `docs/development/TASK-2.7-VERIFICATION.json`
- `docs/development/TESTING.md`
- `jest.auth.config.mjs`
- `package.json`
- `prisma/migrations/20261127220000_authentication_credential_access/migration.sql`
- `PROJECT_ROADMAP.md`
- `README.md`
- `scripts/auth-ci-prepare.mjs`
- `scripts/auth-credential-probe.mjs`
- `scripts/auth-fixture.mjs`
- `scripts/auth-indexed-credential-probe.mjs`
- `scripts/auth-security-verify.mjs`
- `scripts/auth-test-server.mjs`
- `scripts/database-negative-check.mjs`
- `scripts/runtime-smoke.mjs`
- `src/app.module.ts`
- `src/common/filters/http-exception.filter.ts`
- `src/common/http/request-metadata.ts`
- `src/common/http/safe-request-path.ts`
- `src/config/auth.config.spec.ts`
- `src/config/auth.config.ts`
- `src/config/environment.spec.ts`
- `src/config/environment.ts`
- `src/config/setup-application.ts`
- `src/infrastructure/database/auth-lookup-contract.ts`
- `src/infrastructure/database/auth-lookup-manifest.ts`
- `src/infrastructure/database/database-context.ts`
- `src/infrastructure/database/runtime-identity.ts`
- `src/infrastructure/graphql/graphql.config.ts`
- `src/infrastructure/graphql/graphql-errors.ts`
- `src/infrastructure/redis/auth-rate.service.spec.ts`
- `src/infrastructure/redis/auth-rate.service.ts`
- `src/main.ts`
- `src/modules/auth/auth.controller.ts`
- `src/modules/auth/auth.guard.ts`
- `src/modules/auth/auth.module.ts`
- `src/modules/auth/auth.resolver.ts`
- `src/modules/auth/auth.service.ts`
- `src/modules/auth/auth-transport.service.spec.ts`
- `src/modules/auth/auth-transport.service.ts`
- `src/modules/authorization/authorization.service.ts`
- `src/modules/sessions/sessions.service.ts`
- `test/authentication.auth-spec.ts`
- `test/auth-lookup.database-spec.ts`
- `test/database.database-spec.ts`
- `test/graphql.e2e-spec.ts`
- `test/health.e2e-spec.ts`
- `test/identity.database-spec.ts`
- `test/queues.redis-spec.ts`
- `test/rls.database-spec.ts`
- `test/setup-auth-env.ts`
- `test/setup-env.ts`
- `test/setup-redis-env.ts`
