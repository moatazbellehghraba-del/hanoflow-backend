# Backend testing

## Authentication acceptance — Task 2.7

Run npm test, npm run test:db, npm run test:redis and npm run test:auth. The last
command is a separate real PostgreSQL plus marked Redis6381 suite using the actual
restricted application and run-owned fixtures. It binds only127.0.0.1:3000 under
the approved development exception and refuses conflicts. Never run the two
Redis-dependent suites concurrently: both deliberately exercise the guarded test
container outage. Cleanup touches only generated auth prefixes/owned records.

Legacy HTTP/GraphQL foundation fixture suites override authentication only so
synthetic error/parser/cost handlers still exercise their original contracts.
The real auth suite uses the actual default-deny guard, mixed health/identity,
nested resolvers, CSRF, transports, races, limits and outage recovery. Default
offline tests still require no PostgreSQL/Redis access.

After build, node scripts/database-negative-check.mjs checks actual-role tampering
with positive controls around every rollback-only fault. Run node
scripts/auth-indexed-credential-probe.mjs --applied-regression for actual internal
plans on20,000 owned users against the accepted six-migration test state and
independent restoration. It does not reapply SQL or change development. Original
pre-migration evidence is preserved separately. No planner disabling, production
extension or diagnostic privilege is introduced.

Manual commands: node scripts/auth-fixture.mjs create, node
scripts/auth-test-server.mjs and, after stopping that owned server, node
scripts/auth-fixture.mjs cleanup. Passwords enter a hidden prompt/stdin, never
arguments. The ignored manifest stores identifiers only. Full Postman/browser
procedures are in [AUTHENTICATION](../architecture/AUTHENTICATION.md). CI retains
original jobs and adds combined authentication/indexed-plan acceptance to the
database job, with guarded Redis setup/cleanup and unchanged npm ci protections.

## Restricted PostgreSQL acceptance — Task 2.6

Database tests load only .env.test-runtime. Normal application services use
hanoflow_runtime; explicit fixture helpers separately parse .env.test-fixture and
never provide their client to feature DI. Keep loopback/5434/exact hanoflow_test,
distinct development/test and matching expected runtime-user safeguards. Actual
identity/role/privilege checks supplement URL validation. Never export migration,
fixture or administration secrets into the Nest process environment.

After approved setup/migrations: `npm run build`, then
`node scripts/database-acceptance.mjs`. This runs transactional actual-role privilege
fault checks, controlled bootstrap checks, offline tests and every database suite.
Only full success writes the guarded development acceptance marker. The standalone
`npm run test:db` command still runs all real database tests without mocks/skips.
`node scripts/runtime-smoke.mjs` checks compiled healthy/unavailable/wrong-identity
startup, REST/GraphQL contracts and bounded application close on ephemeral ports.

Keep the separate real Redis command and its instance/prefix/container guards.
Never run jobs against development Redis. See [RLS setup/recovery](../architecture/RLS.md)
and [sanitized actual database metadata](TASK-2.6-VERIFICATION.json). Earlier testing
notes below record prior foundation behavior; the current runtime user guard uses
DATABASE_RUNTIME_USER rather than the Compose administration username.

Use Node 24 LTS and the locked npm dependencies. On this workstation activate
the portable runtime through process-local PATH as documented in README.

## Separate verification layers

| Command            | Infrastructure                      | Scope                                                                             |
| ------------------ | ----------------------------------- | --------------------------------------------------------------------------------- |
| npm test           | None                                | Unit/HTTP/GraphQL tests and offline target guards                                 |
| npm run test:db    | Dedicated PostgreSQL, hanoflow_test | Real Prisma queries and HTTP readiness; Redis overridden                          |
| npm run test:redis | Dedicated Redis on 127.0.0.1:6381   | Real Redis/BullMQ execution, outages, restart and shutdown; PostgreSQL overridden |

Default tests do not contact PostgreSQL or Redis. The separate real suites fail
when their infrastructure or required identity/configuration is unavailable; they
do not silently skip or replace their target with mocks. The Redis suite uses the
production AppModule plus test-only queue/processor fixtures. Its PostgreSQL
provider is substituted only so the Redis CI job does not require a database.
Compiled production smoke verification separately checks both real development
dependencies and existing REST/GraphQL health.

## Guarded PostgreSQL identity tests

Both DATABASE_URL (development) and TEST_DATABASE_URL (hanoflow_test) are required.
The existing pre-connection target guard remains unchanged: matching local user,
loopback, configured dedicated port, exact distinct test database. Deploy reviewed
migrations to the verified test target first; restore the development environment
before `npm run test:db`. See [safe deployment workflow](../architecture/IDENTITY.md#migration-and-inspection).

The original four connectivity/readiness tests remain. Task 2.2 adds 42 real
identity tests covering UUID defaults, Unicode canonical email, uniqueness,
lifecycle enums, memberships/composite keys/FKs, removal/reactivation support,
audit scope/correlation/metadata/history, migration checksum, tables, checks,
indexes and explicit collation. Only per-test allocated UUIDs are cleaned up,
in FK-safe order; one direct SQL fixture uses transaction rollback. Never truncate
tables, reset, seed unrelated records or run this suite on development. Apply
migrations separately; tests never repair a missing schema silently.

No new offline test duplicates database constraints. The existing offline layer
continues to verify guards, configuration, dependency-free health and lifecycle.
For changes to fresh CI provisioning, run the database job from a disposable
PostgreSQL 18 cluster with its own loopback namespace, empty `hanoflow` and
`hanoflow_test`, and an isolated checkout. Run the actual CI preparation,
then `npm run db:migrate:deploy` with `HANOFLOW_MIGRATION_ENV=.env.test-migrations`.
Verify that a second deployment reports no pending migrations and that repeat
preparation refuses the initialized target. Continue through fixture policies,
build, database acceptance, marked Redis authentication and the applied indexed
lookup gate. Local acceptance of bootstrap changes requires this fresh run.
The real database suites check the eight checksums, table and schema ownership,
migrator privileges, role memberships and FORCE RLS.

### Tenant invitation persistence

On a disposable fresh CI database, run the existing
`node scripts/database-security.mjs test-fixtures` command after migration
seven. On a separately guarded six-migration test database with historical
fixture policies already present, apply the new migration with the restricted
migration login, then run `node scripts/database-security.mjs test-invitation-fixtures`
to install only the new table's fixture access. The focused command is
`npm run test:db -- --testPathPatterns=tenant-invitation.database-spec`.
The fixture suite rolls back its own rows and needs only SELECT, INSERT and
UPDATE for invitations. Its cases cover database wall-clock expiry, lineage,
immutability, lifecycle, tenant-scoped foreign keys and actual runtime denial.
The existing verifier fault-injection gate checks the invitation ACL, policies
and lifecycle trigger in uncommitted transactions.

### Test-only tenant provisioning

Run `npm run test:db -- --testPathPatterns=tenant-provisioning.database-spec`
on the guarded fixture database after migration seven. The test harness
allocates its own fixture IDs and uses two independent connections for the
slug, owner and lock tests. The core verifies the actual caller transaction
uses the fixture login on `hanoflow_test`. The verifier script exercises
forged runtime and bootstrap contexts, and rejects otherwise unauthorized
effective grants or executable definer behavior in rolled-back test
transactions. The offline HTTP suite checks production module and route
isolation.

### Self-service creation receipts

After migration 8, the fresh gate uses `node scripts/database-security.mjs test-fixtures`.
An isolated seven-migration test database with the existing fixture policies
uses `node scripts/database-security.mjs test-creation-receipt-fixtures` after
the upgrade. The focused command is
`npm run test:db -- --testPathPatterns=self-service-company-creation.database-spec`.
The fixture suite rolls back its rows. The negative verifier proves the trigger
blocks UPDATE and DELETE in a rollback-only administrator transaction with
the trigger still active and the table ACLs and RLS unchanged. It also checks
receipt access denial under forged runtime and bootstrap contexts and detects
injected catalog drift.

## Password tests and benchmarks

Task 2.3 adds 36 offline password tests with real native Argon2 and controlled
capacity/failure fixtures, plus 10 guarded PostgreSQL credential tests. Creation
policy, Unicode, exact parameters, historical verification, PHC resource bounds,
capacity overflow/timeout/release, one-to-one/FK/timestamps and stale rehash support
are covered. Existing identity catalog tests now expect the additional reviewed
migration/table/constraint without losing their original assertions. Default
tests still require neither PostgreSQL nor Redis. Only exact run-owned UUIDs are
removed in the real DB suite, with credentials before users. Assertions never
dump PHC values or raw credential Prisma errors. No secret snapshots are used.

`npm run build`, then `npm run benchmark:passwords`, performs the separate offline
synthetic benchmark with aggregate output only. See PASSWORDS.md and PROGRESS.md
for actual environment, counts, durations and limits; benchmarking is not CI load
testing or production sizing. No CI job changes were needed for Task 2.3.

## Session foundation tests

Task 2.4 adds 27 offline token/policy/failure-boundary tests and 39 real PostgreSQL
session tests. The real suite uses two independently initialized Nest application
pools and verifies distinct backend connections. It checks atomic establishment,
current eligibility/expiry/context, strict rotation, committed replay revocation,
revocation races, revoke-all versus creation, safe audit/logs and SQL constraints.
Real test-only transaction gates prove no raw result escapes before commit; a held
User row proves lock waits fail within budget without consuming the refresh token.
All fixtures use run-owned UUIDs/correlations; cleanup removes only those records,
clearing owned lineage before child-first deletion. No shared table reset/truncate.

Focused command: `npm run test:db -- --testPathPatterns=sessions.database-spec`.
See SESSIONS.md for policy/guarantees and PROGRESS.md for exact acceptance results.
Default tests remain independent of PostgreSQL/Redis; no CI job change is needed.

## Authorization foundation tests

Task 2.5 independently reverified the 324-test baseline before implementation.
New offline catalog/default-deny tests and real multi-pool authorization tests
cover scoped keys, provisioning, effective permissions, runtime context forgery,
both-credential transitions, stale/expired contexts, delegation, history, last-owner
and authority races, rollback and bounded lock waiting. Focused command:
`npm run test:db -- --testPathPatterns=authorization.database-spec`.
Only owned user/tenant UUIDs and exact correlations are cleaned; the system catalog
is never deleted. Bootstrap fixture owners are created atomically while pending.
See AUTHORIZATION.md and PROGRESS.md for actual final results and limitations.

## Dedicated Redis test environment

Run from the backend repository:

```powershell
$env:Path = "C:\dev-tools\node24;$env:Path"
npm run redis:test:up
npm run redis:test:inspect
npm run test:redis
npm run redis:test:stop
```

The up command creates ignored `.env.redis-test` only if absent. It contains
explicit TEST_REDIS_URL=redis://127.0.0.1:6381/0 and a generated UUID
TEST_REDIS_INSTANCE_ID. Existing files are not overwritten. This file is separate
from development `.env`; neither PostgreSQL credentials nor development Redis
configuration is changed. Environment variables take precedence, so contradictory
values fail verification instead of silently switching targets.

Compose uses `compose.redis-test.yaml`, fixed project `hanoflow-redis-test`, service
`redis-test`, pinned `redis:8.2.11-bookworm`, loopback host port 6381/internal 6379,
its own `hanoflow-redis-test_redis-test-data` volume, AOF everysec, 256 MiB maxmemory,
noeviction, PING health checks and 30-second stop grace. There is no automatic
restart policy. Stop preserves the container and volume; up can restart this same
verified environment. No volume deletion or global database cleanup is provided.

Do not delete/recreate `.env.redis-test` while retaining its container/volume:
the marker will no longer match, and the tools deliberately refuse to adopt it.
Resolve identity mismatches through an explicitly reviewed recovery procedure.

## Identity and lifecycle safety

- TEST_REDIS_URL is mandatory and must exactly match the approved test endpoint.
  There is no fallback to REDIS_URL, alternate port/database, remote host or URL
  query option. TEST_REDIS_INSTANCE_ID must be an explicit UUID.
- The up tool verifies Docker labels, exact image, binding, dedicated volume and
  container environment before seeding `hanoflow:test-instance` using SET NX. It
  never overwrites an existing marker. The marker value includes the project/UUID.
- The suite verifies the marker through a real read before constructing queues.
  Before deliberate outages, that verified identity is retained together with the
  exact container ID. Creating an app while Redis is stopped uses this established
  identity and cannot switch the target.
- Every stop/start/restart goes through scripts/redis-test.mjs. It checks project,
  service, image, loopback port, volume, instance environment and expected container
  ID. Running containers must also pass the Redis marker check before lifecycle
  operations. No arbitrary container argument is accepted.
- Every application instance gets a fresh prefix containing run and instance UUIDs.
  Cleanup first closes its app, rechecks identity, and scans/unlinks only prefixes
  created by the current run. No FLUSHALL, FLUSHDB or unrelated key deletion.
- Failure teardown restores only the verified isolated container and releases test
  processor gates. Development Redis/PostgreSQL are never stopped or restarted.

## Real acceptance coverage

The real suite verifies server settings, job publication/state transitions/result,
correlation persistence, two failures followed by success, terminal three-attempt
failure, exponential backoff with timing tolerances, and identical job IDs in
independent prefixes. Retry timing is observed through worker active events.

Controlled outage checks verify bounded producer failure, dependency-free REST and
GraphQL liveness, safe readiness 503, bounded initialization without Redis and
readiness/worker recovery on the same application. A normal Redis restart verifies
waiting-job and instance-marker persistence with AOF enabled.

Shutdown checks cover rejecting new publication, draining a held active job,
cooperative cancellation at the real deadline, normal worker/queue closure and
shutdown while Redis is unavailable. Client inventories must return to the single
test observer after every case. `--detectOpenHandles` is enabled; there is no forced
Jest exit. Tests use finite state polling and deadlines rather than long sleeps.

The full active-job timeout case intentionally consumes about 29 seconds to test
the real approved 30-second budget; do not shorten it to claim equivalent coverage.

## CI and limits

GitHub Actions retains the existing application and real PostgreSQL jobs. A separate
Redis job uses the same pinned Compose file and npm setup/inspection/stop commands,
so identity and lifecycle checks match local execution. It creates its own test
identity and runs the full real suite. Always-run cleanup stops only that verified
container. Workflow configuration can be checked locally, but local execution is
not evidence of a GitHub Actions run.

Normal restart persistence is not a crash/power-loss durability test. AOF everysec
may lose recent writes after abrupt host failure. Timing checks allow scheduling
variation, not unlimited delays. Cancellation is cooperative, and future business
handlers still require idempotency, bounded external I/O and tenant authorization.
The foundation is for local development, not production readiness. Existing
security advisories and deployment restrictions remain in force.

See PROGRESS.md for exact executed counts, durations, corrections and outcomes.
