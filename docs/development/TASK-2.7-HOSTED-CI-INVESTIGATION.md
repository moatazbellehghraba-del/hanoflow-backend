# Task 2.7 hosted CI migration failure investigation

## Approved correction and local regression result — 2026-12-02

The correction passed locally on `feature/authentication-api` at base `b73ff28`.
Hosted run 46887571853 then passed `checks`, `database` and `redis` on `a185010`.
PR #6 merged at `e81956b4d12c4a3265e779e7062f9ad09fadf004` on 2026-12-02.
The original investigation and JSON record the earlier failure and diagnostic control.
[PR #6](https://github.com/moatazbellehghraba-del/hanoflow-backend/pull/6) · [Backend CI run](https://github.com/moatazbellehghraba-del/hanoflow-backend/actions/runs/46887571853)

The failing hosted job hardened empty schemas first. Migration 1 then tried
to create the public schema as the restricted migrator and received SQLSTATE 42501. Prisma surfaced the subsequent 25P02 from the aborted transaction.
The corrected CI preparation uses the following sequence.

1. Verify CI mode, ignored and absent credential files, actual administrator
   session/database identity, ownership, expected cluster roles and fresh
   catalogs on **both** fixed loopback targets. Hold a database advisory lock
   across preparation and exclusively create the ignored administrator file.
2. In a private temporary directory, verify the pinned SHA-256 of each of the
   four pre-RLS SQL files and copy the exact bytes. The ordinary Prisma CLI
   deploys that restricted list to both databases as the CI administrator.
   The private config reads its URL from the child environment. Temporary
   config and migration copies are removed on success or a caught failure.
3. Revoke PUBLIC CONNECT on the CI development database before creating the
   fixture login. The existing four-migration `prepare-test` path verifies both
   ledgers and seed counts, creates scoped credentials and transfers ownership
   in the test database. The existing workflow then deploys migrations 5 and 6
   to that database as `hanoflow_migrator` via `.env.test-migrations`.

### Fresh database evidence

The corrected repository script ran unchanged in a disposable Linux Node
24.23.0 / npm 11.21.3 runner with PostgreSQL 18.7 on private loopback port 5434.
The CI development reference had four finished migrations. The test database
had six finished migrations in order, with zero failed or rolled-back rows.
All ten recorded checksums across the two databases matched their corresponding
SQL files. The six exact SHA-256 values are also recorded in the investigation
JSON. A second full Prisma deployment reported `No pending migrations to apply.`

The administrator retained database ownership. The migrator owned both test
schemas and all twelve application tables, each with ENABLE and FORCE RLS.
All four restricted roles lacked database CREATE/TEMP and elevated role
attributes. The sole membership for these four roles allowed the migrator to
SET the NOLOGIN bootstrap role, with INHERIT and ADMIN both false. Runtime
could not read migration metadata. The actual fixture login was denied a new
development connection and could connect to the test database. Runtime identity
verification passed and rejected 20 transactional privilege faults and the
administrator identity. Controlled tenant-role provisioning created seven roles,
was idempotent on repeat, and rejected mapping drift.

Preparation refused an existing scoped credential file, an unexpected role and
an object in the second database before migrating either database. Repeating
successful preparation refused the existing administrator file. In a second
fresh cluster, a read-only setting on the test database caused a genuine Prisma
failure after all four development migrations had finished. The test ledger and
restricted roles were absent, the temporary Prisma directory was removed, and
the exclusive administrator file remained. Both a same-workspace retry and a
clean-workspace retry against that partial cluster refused to proceed.

### Gates executed for this correction

| Gate                                                                        | Result                                                                                                           |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Locked Linux install, Prisma validate/generate, Nest build, lint, typecheck | Passed                                                                                                           |
| Offline and HTTP Jest projects                                              | 274 passed in 23 suites                                                                                          |
| Real PostgreSQL                                                             | 182 passed in 7 suites, including the new ownership, CREATE/TEMP and bootstrap membership regression             |
| Real PostgreSQL + Redis authentication                                      | 30 passed in 1 suite, including distributed admission, outage and recovery                                       |
| Real Redis and BullMQ                                                       | 11 passed in 1 suite, including persistence, retries and bounded shutdown                                        |
| Applied indexed credential lookup                                           | 12 selective cases on 20,002 rollback-only fixtures, 5 negative contract cases, independent restoration verified |
| Local repository checks                                                     | Prettier, Git whitespace and credential-pattern checks passed                                                    |

**497 Jest tests passed across 32 suites, zero failures.** The 85 supplemental
HTTP, 40 preflight/security and 35 browser assertions belong to the earlier
acceptance run. The hosted YAML and commands are unchanged. For local Redis
lifecycle operations only, the private test harness used a unique Compose
project and verified the shared private network namespace in place of a host
port publication. A narrowly scoped command relay controlled that project's
actual Redis container. The application, Jest cases, identity marker, Redis
durability settings and outage/restart checks ran against real services.

After verification, the five disposable containers, two named volumes,
network, temporary Node image and scratch files were removed. The three
existing workstation services retained their container IDs, start times,
volume names and healthy states. No host database endpoint was used by the
runner. All production-release restrictions remain in effect.

## Original investigation — 2026-12-02

## Repository and hosted result

Working tree was clean before investigation. Current branch is
`feature/authentication-api`, HEAD `b73ff28228441c8ae8081c81ad93f1ea4019d419`.
Local main, origin/main and live remote main all point to
`7cd0a9e496067a74a1daf863d080e8819e9fa008`. GitHub API confirms PR6 is open,
unmerged, targeting main from feature/authentication-api. Its synthetic merge
commit is not evidence of a completed merge. Correction should target this feature
branch, after approval; no new branch from main is needed.

Hosted run46879448763 was independently inspected through read-only GitHub API:
checks passed, redis passed, database failed at npm run db:migrate:deploy.
No fetch, checkout, staging, commit, push, merge or deployment was performed.

## Confirmed first error

In migration `20261126190000_core_identity`, line5:

```sql
CREATE SCHEMA IF NOT EXISTS "public";
```

The original PostgreSQL error reproduced under the actual restricted migration
login is:

```text
SQLSTATE 42501
permission denied for database hanoflow_test
```

The later error is secondary:

```text
SQLSTATE 25P02
current transaction is aborted, commands ignored until end of transaction block
```

Migration1 begins a transaction. PostgreSQL rejects its first DDL statement;
subsequent work in that transaction receives25P02. Prisma's observed deploy output
reports that secondary error, masking the original permission denial. The exact
PostgreSQL error was captured by executing the first unchanged statement on a
fresh transaction under the same actual migrator login and then observing25P02.
No application tables were created; later migrations were never reached by the
failing deployment. This is not a failure in the new credential migration.

## Local versus hosted initialization

| Stage                        | Existing local acceptance databases                              | Fresh hosted path                                            |
| ---------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------ |
| Migrations1–4                | Already applied before restricted roles/hardening                | Not applied                                                  |
| Security prepare             | Existing four-migration path; schema/table ownership transferred | CI empty-target path; restricted roles/schemas created first |
| Database owner               | Controlled administrator hanoflow                                | Same                                                         |
| public owner after hardening | hanoflow_migrator                                                | Same                                                         |
| Migrator schema USAGE/CREATE | True/true                                                        | True/true                                                    |
| Migrator database CREATE     | False                                                            | False                                                        |
| Next migration to execute    | Later migrations that use existing schemas                       | Migration1 attempts CREATE SCHEMA                            |
| Outcome                      | Existing-database tests passed                                   | First migration fails42501                                   |

`scripts/database-ci-prepare.mjs` writes scoped CI configuration, revokes PUBLIC
CONNECT on the CI development database and invokes security prepare with
HANOFLOW_EMPTY_CI_DATABASES=1. `database-security.mjs` gives the migrator CONNECT,
transfers public schema ownership and creates hf_security as migrator-owned.
It does not grant database CREATE. `prisma.config.ts` correctly loads the isolated
test migration URL from .env.test-migrations; actual current_user and session_user
were both hanoflow_migrator. This is a sequencing/prerequisite mismatch, not an
incorrect URL, missing schema ownership or runtime connection fallback.

PostgreSQL requires CREATE on the current database for CREATE SCHEMA. Owning public
and having CREATE inside it does not satisfy that requirement; IF NOT EXISTS does
not bypass the privilege check in the reproduced PostgreSQL18.7 environment.
See [PostgreSQL18 CREATE SCHEMA documentation](https://www.postgresql.org/docs/18/sql-createschema.html).

The reproduction has UTF8/en_US.utf8 and pg_unicode_fast present. The failing
statement precedes Unicode checks and all enum/table definitions. Both hosted and
reproduction use postgres:18; reproduction resolved the existing image to
PostgreSQL18.7 (Debian18.7-1.pgdg13+5), image ID recorded in the JSON evidence.
The hosted runner's exact image digest/minor version was not independently
confirmed; no minor-version-specific behavior is required to explain this failure.

## Isolated reproduction

Used portable Node24.22.3/npm11.19.1 and existing pg/Prisma7.10.1/Docker tools.
No dependencies, image updates or diagnostic extensions were installed.

Each attempt used a unique hanoflow-ci-investigation container, named volume and
private Docker bridge network, with only127.0.0.1:15434 published. No existing
volume/network/credential configuration was mounted or inherited. Databases named
hanoflow/hanoflow_test existed only inside that new cluster. The initial test
database had zero application objects.

For running existing host tools on this separate port, private copies of the two
provisioning scripts changed only5434→15434. Their SQL, role names/attributes,
initialization order and guards were otherwise preserved. Prisma config/schema
and all six migration SQL files were copied byte-for-byte; original files were
hashed before/after. Environment files and random passwords existed only in the
ignored private workspace and were removed. No secrets appear in evidence.

Observed failing path:

1. Fresh PostgreSQL18 cluster; create the isolated test database.
2. Run the existing CI provisioning sequence in private copies: exit0.
3. Verify actual migrator: NOSUPERUSER/NOBYPASSRLS/NOCREATEDB/NOCREATEROLE/NOINHERIT,
   database CONNECT=true, database CREATE=false, public USAGE/CREATE=true,
   public owner=hanoflow_migrator.
4. Attempt deploy with all six migrations available: exit1, applying migration1,
   identical25P02 output to hosted CI.
5. Capture first statement's42501 directly. A rollback-only CREATE TYPE in the
   owned public schema succeeds, confirming schema DDL access. The same existing
   schema command succeeds under the already-existing administrator. No new
   privilege grant was used as a workaround.
6. The failed ledger entry was left untouched; zero application tables existed.
   The whole disposable cluster was removed, not resolved or reset in place.

The initial diagnostic setup needed TCP readiness rather than PostgreSQL's
initialization-only Unix socket, a reachable private bridge publication, and a
PostgreSQL18 catalog query for collation metadata. Those setup attempts were also
fully cleaned. They are not additional application defects. A staged comparison
initially refused incomplete diagnostic setup; restoring the original CONNECT
safeguard and proper private environment serialization allowed the control below.

## Independent staged-bootstrap diagnostic control

A second fresh cluster tested the historical local order, without changing any
repository implementation or broadening a role:

1. Apply the exact original first four migrations using the existing controlled
   administrator to both empty CI databases, through Prisma and a private
   four-migration directory/configuration.
2. Preserve the original PUBLIC CONNECT revocation and invoke the existing
   nonempty four-migration security-preparation path. Its migration/checksum,
   Permission5/other-zero-record, role/file and ownership safeguards remain active.
3. Apply the remaining original migrations5 and6 with the actual restricted
   hanoflow_migrator login through the ordinary six-migration directory.

Result: all six test-database migrations finished normally with original checksums;
12 application tables exist and all12 ENABLE/FORCE RLS. Migrator database CREATE
remained false, and superuser/BYPASSRLS remained false. This is disposable
investigation evidence, not an implemented project fix. Full runtime/application
acceptance was not rerun against that control; it is required after the approved
correction is implemented.

## Proposed smallest correction without broader grants

Primary proposed implementation file: **scripts/database-ci-prepare.mjs**.

Make the fresh CI bootstrap reproduce the already-supported local preparation
sequence, rather than granting database CREATE to migrator:

- Enforce CI-only mode, exact approved loopback targets, genuinely empty databases
  and absence of unexpected roles/credential files before bootstrap.
- Use the existing controlled administration capability only in this provisioning
  process. Bootstrap the exact allowlisted original migrations1–4 into both fresh
  CI databases with ordinary Prisma migration accounting. Use a private generated
  migration config/directory, copy bytes unchanged and verify checksums. Keep
  administration URLs solely in that child process's scoped environment.
- Clean the private config/directory and run existing security prepare-test in its
  four-migration mode; remove the empty-target flag for this call. Preserve PUBLIC
  CONNECT sequencing and all existing refusal/ownership/data guards.
- Keep the workflow's subsequent full deploy under the migrator, which applies5–6.
  Preserve .env.test-migrations and the actual-login checks. Runtime never receives
  administrator or migration credentials.

No historical migration, prisma schema/config, runtime implementation or new
security grant is necessary. The workflow can keep its existing commands. A small
separate test/verification fixture for the CI bootstrap and updates to TESTING/RLS
setup documentation should accompany the approved implementation. Exact choice of
helper location can be reviewed then; no helper has been added to project scripts.

Do not remove the first CREATE SCHEMA statement, skip/mark migration1, grant broad
privileges, change database ownership, grant database CREATE/TEMP to runtime,
introduce a privileged runtime client, or make migrator superuser/BYPASSRLS.
A temporary database CREATE grant to migrator would be a separate security-design
exception; it is neither proposed as the preferred correction nor applied here.

Security impact: the proposed administrator phase exists only for guarded empty CI
bootstrap and mirrors the historical local sequence. It adds no capabilities to
any application or migration login. Existing tables/RLS are never disabled; RLS is
introduced by its unchanged fifth migration. First-four objects transfer to the
reviewed migrator owner through existing hardening. One downside is an explicit
bootstrap phase that must stay allowlisted and covered by a fresh-target test.

## Required verification after approval

1. Fresh isolated PostgreSQL18 deployment using the corrected actual CI scripts,
   unmodified SQL and both CI database names. Assert initial emptiness, all six
   exact checksums/finished records in test and no failed/unresolved ledger rows.
2. Re-run deploy and assert no-op/idempotence; refuse nonempty/unrecognized
   bootstrap targets and unexpected roles/files. Verify temporary config cleanup
   on failures without logging secrets or marking migrations applied.
3. Verify actual migrator/runtime/fixture identities, owners, effective grants,
   role memberships, schema/database privileges, fixture development CONNECT denial,
   twelve FORCE-RLS tables and the pinned credential lookup function/ACL/policies.
4. Run existing runtime negative cases, controlled bootstrap checks, all496 local
   tests, actual DB/Redis/authentication suites and rollback-only indexed lookup
   regression against the fresh CI target. Preserve test-only namespace/identity
   guards and existing limits; adapt only dedicated test harness targets if needed.
5. Run format, lint, typecheck, build, Prisma validation, workflow/schema checks,
   secret hygiene and git diff checks. No dependency advisory remediation here.
6. After separate Git approval, push the correction to the still-open feature PR
   and require all three hosted Backend CI jobs green before merge. Inspect the
   first original SQL error if another migration fails; do not waive failures.

No correction or regression-test implementation is authorized by this report.
Hosted CI remains blocked pending approval, implementation and successful rerun.
Task2.8 has not started. Local acceptance history remains valid as local evidence;
it did not establish fresh hosted bootstrap acceptance.

## Cleanup and remaining state

Every investigation-owned container, volume, network and private environment/config/
migration-copy directory was removed with exact identity/label/boundary checks.
Independent Docker label inventories are empty; port15434 is no longer listening.
Existing PostgreSQL and Redis container IDs, mounts, start times and health states
are unchanged, and all three remain healthy. Existing development/test databases
were not connected to for mutation; reproduction clients targeted only15434.
No original schema, migration, package, lockfile, application, provisioning script
or workflow was changed. Only this report, its sanitized JSON evidence and a
progress checkpoint were added/updated. No branch/ref/history mutation or Git
write operation occurred.

Evidence: [sanitized reproduction and control](TASK-2.7-HOSTED-CI-INVESTIGATION.json).
This investigation preceded the approval and implementation recorded above.
