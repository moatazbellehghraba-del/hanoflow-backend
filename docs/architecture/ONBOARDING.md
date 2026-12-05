# Tenant onboarding and invitations — Task 2.8.1

The owner approved the Task 2.8.1 architecture direction on 2026-12-02.
Task 2.8.2 covers persistence and default-deny RLS. The exact privileged
database capability for later operations remains unapproved.

## Approved owner decisions

- Self-service is open to verified eligible users. The initial configurable
  limit is three self-service companies per user. Controlled onboarding is
  supported, with platform authorization and attribution deferred to Task 2.11.
- ADMIN-to-ADMIN invitations follow the existing RBAC delegation ceiling.
  Each invitation grants one predefined role. Employee invitations expire after
  72 hours. Initial-owner invitations will expire after seven days.
- GraphQL is the tenant invitation management transport. Registration and
  invitation credential exchanges use REST. Membership restoration and
  automatic tenant switching are outside onboarding.

## Baseline and architecture

The clean `feature/tenant-onboarding` branch began at
`e81956b4d12c4a3265e779e7062f9ad09fadf004`, matching local `main`,
`origin/main` and live GitHub `main` at verification. Git records a two-parent
merge, with `a185010` as its second parent and `b73ff28` as that commit's
parent. The merge tree matches `a185010`. GitHub records PR #6 merged on
2026-12-02 at 13:04:23 UTC and Backend CI run 46887571853 succeeded on
`a185010` in `checks`, `database` and `redis`. The final recorded local
baseline is 497 tests across 32 suites. Earlier HTTP, preflight and Edge
checks remain prior acceptance evidence. All six historical migration files
were reviewed and their file hashes match the recorded evidence.
[PR #6](https://github.com/moatazbellehghraba-del/hanoflow-backend/pull/6)
[Backend CI run](https://github.com/moatazbellehghraba-del/hanoflow-backend/actions/runs/46887571853)
[Fresh database evidence](../development/TASK-2.7-HOSTED-CI-INVESTIGATION.md)

Use a non-global onboarding module in the NestJS/TypeScript modular monolith.
Compose the existing identity, sessions, authorization, audit and database
contracts with the singleton restricted Prisma client for normal requests.
PostgreSQL owns identity, invitations and workspace state. Keep BullMQ and
Redis in their existing infrastructure roles. Reuse the bounded admission
pattern for new operations subject to a separately reviewed budget. REST
handles credential exchanges and GraphQL can expose protected internal views
and operations through the same use cases. Global identities retain multiple
tenant memberships and opaque PostgreSQL-backed sessions.

The runtime currently lacks User, Tenant, Membership and PasswordCredential
creation privileges and direct canonical email reads. The existing pinned
login selector returns an ID for login proof. The controlled bootstrap command
initializes seven predefined roles and their mappings for a known tenant,
through a separate process and `SET LOCAL ROLE hanoflow_bootstrap`. That role
cannot create a tenant, insert its owner, or activate it today. Onboarding
needs reviewed operation-specific access paths and a forward migration.
[RLS](RLS.md) · [Identity](IDENTITY.md) · [RBAC](AUTHORIZATION.md) ·
[Authentication](AUTHENTICATION.md)

## Self-service company registration

1. After Tasks 2.9 and 2.10 and public-exposure review, accept a registration
   request with email, company name and slug. Acknowledge uniformly with 202.
   Task 2.9 owns mailbox proof with a distinct registration purpose. Hold a
   short-lived request with no durable slug reservation, User row or password
   until proof. Bind the completion intent to the normalized request and
   require the claimant to confirm workspace details.
2. Canonicalize email exactly like existing identity SQL, including the same
   ASCII trim set, PostgreSQL Unicode lowercase and bytewise `C` equality.
   Preserve display email separately and the global unique canonical value,
   including deactivated users. Apply the existing email validation contract.
   Trim company name, require 1–200 characters, and reject control characters.
   Require a 1–100 character lowercase ASCII slug matching
   `^[a-z0-9]+(-[a-z0-9]+)*$`. Enforce the existing global unique constraint,
   including closed workspaces. Review reserved slugs and company eligibility
   before exposure. Slug uniqueness provides workspace addressing. Operator
   review of a legal entity would require its own verified identifier and rule.
3. A new identity may complete only with a fresh mailbox proof and a password
   chosen at completion. Reuse the Identity password policy and bounded
   Argon2id hasher outside locks. Consume proof, create User/PasswordCredential
   and record truthful verification and ACTIVE status in the same transaction as
   tenant completion. Existing ACTIVE, verified users must authenticate as that
   exact identity and bind their session to the registration proof. Preserve
   their credential and other memberships. PENDING accounts follow separately
   approved Task 2.9 completion rules. SUSPENDED and DEACTIVATED accounts remain
   ineligible for self-service completion. If a concurrent insert wins canonical
   uniqueness, roll back and require the authenticated existing-user path.
4. For a successful completion, create a PENDING tenant, initialize the
   predefined role catalog, create its ACTIVE membership and first OWNER
   grant, activate only after checking eligible ownership, and write success
   audits atomically. Store a secret-free completion receipt in the same
   transaction. A pre-commit failure rolls back everything, including the
   proof consumption. Slug races resolve at the unique index, and only a
   proven claimant sees a slug conflict. The losing request can submit a new
   normalized intent for a different slug.
5. New users sign in via the existing login flow. Existing users continue
   with their current session. Workspace selection uses the existing explicit
   operation with current access and refresh credentials, expected context and
   rotation. Completion leaves the current session context and expiry intact.

Task 2.8 can deliver internal validation, transactional completion with injected
trusted proof contracts, and integration tests using isolated synthetic identities.
Real mailbox verification, recovery, proof issuance and consumption belong to
2.9. Delivery and durable retry belong to 2.10. Public registration stays
unavailable until both integrations and exposure review pass.

## Controlled company onboarding

A future Task 2.11 platform operator must have a current platform session, MFA
and explicit company-onboarding authorization. Tenant ownership conveys no
platform authority. Accept name, slug, intended owner email and a scoped
idempotency key. In one transaction, create the PENDING tenant and a single
initial-owner invitation, and record the operator's verified platform identity
and correlation. Enforce global slug uniqueness and one pending first-owner
invitation per tenant. A resend replaces that invitation atomically. Pending
tenants are excluded from ordinary tenant selection and employee administration.

Completion requires the intended current ACTIVE, verified identity and a valid
first-owner invitation. A new recipient first completes the Task 2.9 identity
flow, then signs in. In the acceptance transaction, initialize seven roles,
create the membership and first OWNER grant, consume the invitation, assert
eligible ownership, then activate and audit. For a pending tenant created by
an operator, failed acceptance preserves that pending tenant. An expired or
revoked invitation leaves the tenant pending for authorized replacement or a
future closure process. An invitation's issuer identity and target eligibility
remain auditable. Task 2.11 must define current operator authorization for
replacement and outstanding initial-owner acceptance, including operator
revocation. Until these decisions and integrations are available, build a guarded
internal foundation and exercise it in tests with owned fixtures. A live platform
entry point requires Task 2.11.

## Employee and partner invitations

Create, list, revoke and replace invitations only in the current ACTIVE tenant
using a verified tenant session and current RBAC. Require
`tenant.memberships.manage` plus the existing delegation check for the
requested template, including the permission ceiling. Recheck the issuer's
current eligible membership and delegation at acceptance. Bind it to the
original same-tenant membership ID. A different eligible administrator can
revoke or replace the invitation under their own current authority.

| Requested template                                                 | Eligible delegator                                                                                                                             |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| OWNER                                                              | Eligible OWNER with current `tenant.ownership.manage` and the full OWNER ceiling. Initial ownership uses the workspace activation transaction. |
| ADMIN                                                              | OWNER or ADMIN with current `tenant.roles.assign` and all permissions in the ADMIN ceiling, consistent with current RBAC.                      |
| DISPATCHER, WAREHOUSE_OPERATOR, FINANCE_OFFICER, COURIER, MERCHANT | OWNER or ADMIN with current membership management and assignment authority and the applicable template ceiling.                                |

An invitation carries one predefined role. Existing active members use the
ordinary role-change workflow. Suspended or removed memberships require a
separately reviewed restoration decision. Pending invitations confer no access
and count as zero eligible owners. Multiple owners remain supported, with
current eligible-owner checks on subsequent mutations. COURIER and MERCHANT
invitations establish identity membership only. Future delivery assignment,
merchant profiles, financial authority and resource ownership require dedicated
domain models and authorization.

Bind the invitation to canonical mailbox. The recipient signs into the intended
ACTIVE verified identity. Resolve the current verified email match in the final
transaction under the User lock, so email changes and eligibility transitions
cannot race acceptance. If an account is new, Task 2.9 handles verification and
credential creation before acceptance and sign-in. Possession of an invitation
alone authorizes neither login nor mailbox verification. Acceptance adds one
tenant membership and its initial role without affecting memberships elsewhere.

### Lifecycle and delivery

| State    | Transition or effect                                                                                                        |
| -------- | --------------------------------------------------------------------------------------------------------------------------- |
| PENDING  | Eligible only before `expiresAt` according to the database clock after locks.                                               |
| ACCEPTED | Terminal. Only a committed membership and role grant can consume the invitation.                                            |
| REVOKED  | Terminal. An authorized manager may revoke it, including during replacement.                                                |
| EXPIRED  | Terminal. Computed when a pending invitation reaches its deadline and persisted on next targeted management or replacement. |

Use a separate invitation purpose prefix and 32 cryptographically random bytes
encoded canonically as Base64URL. Persist only its SHA-256 digest. The bearer
secret travels through a reviewed delivery boundary, never a list response or
an administrator's ordinary create response. Expiry is 72 hours for employees
and seven days for initial owners.
Require a deliberate authenticated POST to consume an invitation. Link previews
and GET requests are inert. Use a trusted landing origin and transmit redemption
proof in the body after login. Keep it out of server URLs, access logs,
analytics, redirects and referrers.

Creation deduplicates pending invitations for the same tenant and mailbox.
Replacement locks and retires the old record before inserting the successor
with a fresh digest and expiry, in one transaction. Same-key retries recover the
receipt without repeating delivery or rotating the secret. The old secret
immediately loses eligibility. Task 2.10 must resolve durable delivery with
digest-only persistence. Queue messages carry invitation or outbox IDs.
If unattended delivery requires recoverable secret material, design and approve
a separate purpose-bound protected delivery store and bounded retention in 2.10.
Keep delivery unavailable until that contract is accepted. Task 2.8 tests can
capture the ephemeral secret in an isolated in-memory fixture sink.

## Proposed persistence

| Record                                | Fields, constraints and indexes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TenantInvitation                      | UUID, tenantId, kind INITIAL_OWNER or MEMBER, recipientCanonicalEmail with `C` collation, same-tenant role ID for MEMBER, fixed OWNER semantics for INITIAL_OWNER, unique 32-byte digest, status, issuedAt, expiresAt, issuedByMembershipId plus issuedByUserId for MEMBER, future typed platform issuer reference for INITIAL_OWNER, acceptedAt/acceptedMembershipId, revokedAt and actor source, optional replacesId. Add composite same-tenant FKs for role, issuer membership and recipient membership. Restrict deletes and updates of referenced identity.                                          |
| Invitation indexes and checks         | Unique `(tenantId,id)`, one pending employee invitation per `(tenantId,recipientCanonicalEmail)`, one pending initial owner per tenant, `(tenantId,status,issuedAt,id)` for pagination, and `(status,expiresAt,id)` for bounded expiry scans. Use status-only partial predicates and retire expired rows under lock before reuse. Check issue/expiry chronology, compatible kind/actor/role and mutually exclusive terminal timestamps. Bind successors to the same tenant and enforce at most one successor per replaced row. Make tenant, recipient, digest, target role and issuance fields immutable. |
| Registration intent and mailbox proof | Logical contract for Task 2.9. Expiring purpose-bound request with normalized email/workspace intent, verification and consumption markers, optional proven User ID and stable attempt ID. Keep pre-verification requests bounded, with no Tenant/User FK requirement or slug reservation. Reuse 2.9's reviewed proof storage once defined.                                                                                                                                                                                                                                                               |
| Operation receipt                     | Prefer invitation row IDs and a registration completion reference over a general-purpose ledger. Mutations accepting an idempotency key need durable uniqueness on operation and actor/tenant or verified attempt, a normalized intent fingerprint, safe result references and bounded retention. Add a minimal receipt table only for operations whose existing record cannot cover retries.                                                                                                                                                                                                             |

Use UUIDv4 and `timestamptz(3)`, with explicit database constraints where Prisma
cannot express partial indexes or custom checks. Keep historical rows and
decide retention, data access and eventual erasure for invitation recipient
addresses before release. Task 2.8.2 should add schema in small forward steps.
Defer platform-specific FKs and production proof storage until their owning
tasks define trusted principals and proof contracts.

## Restricted persistence and transaction rules

- Apply ENABLE and FORCE RLS to every new protected table. Tenant management
  policies require a context minted and revalidated from the current session
  in the same transaction, with explicit tenant predicates and composite keys.
  Project metadata only. Recipient email access, if approved for managers,
  belongs in a separately authorized explicit projection. General protected
  reads have no access to digest columns. Table ownership remains with the
  migrator. Restrict INSERT and changes to workflow disposition columns.
  Immutable identifiers prevent reparenting even when an operation needs a
  lock-enabling column grant.
- Keep cross-context redemption separate from ordinary tenant CRUD. A
  candidate lookup may bind an exact digest to a transaction and return only
  immutable references for ordered locks. It supplies a candidate, never a
  tenant proof. Compare the proof and recipient again under locks before any
  write. The ordinary runtime has no direct recipient-email scan, password
  insert, tenant activation, or general membership insert.
- For approval in 2.8.2/2.8.3, evaluate a dedicated narrow database operation
  for recipient matching and cross-context write sets. One viable design is
  a fixed-signature SECURITY DEFINER owned by a dedicated NOLOGIN,
  NOBYPASSRLS capability with explicit FORCE-RLS policies and only the
  columns and commands needed for that operation. Verify exact digest,
  current verified recipient and expected workflow preconditions before
  returning a minimum result. Ordinary runtime gets only exact EXECUTE, no
  membership or base grants. Revoke PUBLIC execution, schema-qualify objects,
  pin search path and definitions, and account for role creation under the
  existing controlled provisioning model. Role creation, any extra definer,
  and its grants require explicit approval. Alternatively, assess a
  transaction-local context with scoped SECURITY INVOKER operations against
  the same exposure bounds. Prefer the path that proves the required write
  set without exposing email or credential columns. The current login
  selector and credential access remain in their existing proof boundary.
  With no approved path, limit implementation to guarded fixtures and pure
  use cases.
- Separate the write sets by operation. Employee redemption can read one
  invitation, compare one verified recipient, inspect the issuer's current
  authority, insert one destination membership and one role interval, set
  acceptance fields on that invitation and append fixed audit actions.
  First-owner activation adds role and mapping initialization for that one
  pending tenant and an update of the tenant status and timestamp. Controlled
  initiation adds one pending tenant and one initial-owner invitation.
  Future proof-backed self-service adds one pending tenant and, on the
  new-user path, inserts one User and PasswordCredential. Existing-user
  completion has no credential write. Each operation needs named role and
  column rules and policies tied to its internally verified target.
  Keep unrestricted credential writes, membership updates and table access
  outside these operation capabilities. Enforce source eligibility under lock
  and avoid RLS policy cycles.
- Controlled provisioning stays outside normal Nest runtime authority.
  Reuse RoleProvisioner's catalog validation and audit semantics from the
  same onboarding transaction. The existing CLI cannot be invoked as a
  second transaction during acceptance. A future reviewed activation
  capability must atomically scope writes to the new or pending tenant and
  eligible owner. Explicitly allowlist new audit actions and install
  per-operation RLS policies. Update the pinned runtime verifier and policy
  dependency graph with the forward migration. Prove stale, forged or empty
  context fails closed and pooled transactions leave no context behind.

Preserve the existing lock sequence. Determine candidate IDs without taking
out-of-order locks, then take all required User locks in sorted UUID order
(including recipient and issuer when applicable), extend with exact
PasswordCredential lock only for credential creation/validation, then lock
Session, sorted Tenant rows, and Membership rows in sorted order. Take the
tenant write lock up front for a mutation, followed by invitation, receipt
or Task 2.9 proof rows in a documented fixed order. Any existing refresh
operation retains its Auth lock order and executes separately. When a
candidate changes after discovery, re-evaluate under locks or reject and
restart at the entry point. New identities use the unique index as the
serialization point. Shared lifecycle writers must coordinate across all
affected tenants under the User lock before changing eligibility. A tenant
cannot activate without an eligible ACTIVE verified OWNER recorded in that
transaction. Owner and membership changes use the established tenant lock
and owner invariant. Tenant suspension/closure blocks issue and redemption.
Existing sessions observe current eligibility and membership on protected
requests. Invitation acceptance does not rotate or elevate a session.

Check expiry using the database clock after waiting on contested locks.
Accept, revoke and replace serialize on the tenant and invitation. The first
successful mutation determines the state and the other revalidates. Grant
no access for stale role templates, deauthorized inviters, suspended
recipients or revoked invitations. Roll back all durable writes on an
invariant or audit failure. Keep established 750 ms lock, 1 s acquisition,
2 s statement and 5 s transaction budgets. Hashing, delivery and Redis
operations occur outside transaction locks. Return a controlled retryable
error for lock/service pressure. After an ambiguous commit, a separately
authenticated claimant or manager can reconcile by scoped receipt or
membership state. A consumed digest confers no authority, and the server
does not blindly retry a write or replay a secret.

### Audit

Successful events commit with their protected write. Proposed actions include
`tenant.onboarding_started`, `tenant.activated`,
`tenant.invitation_created`, `tenant.invitation_revoked`,
`tenant.invitation_replaced`, `tenant.invitation_accepted` plus existing
role provisioning and assignment events. Record the current verified actor,
tenant scope, target UUID, outcome, server correlation and allowlisted
enum/count metadata. Use a system actor only for genuine system actions.
Task 2.11 must define how a platform operator reference is attributed and audit
both the operator action and the tenant result. Keep recipient addresses, raw
tokens, digests, passwords and provider payloads out of audits and telemetry.
Record bounded security telemetry for denied attempts.

## Proposed API contracts and exposure

| Operation                   | Transport and inputs                                                                                                                                               | Result and availability                                                                                                                                                                                                |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start self-service          | POST `/api/v1/onboarding/registrations` with email, name, slug and idempotency key                                                                                 | Uniform 202. After 2.9 proof, 2.10 delivery and public review.                                                                                                                                                         |
| Complete self-service       | POST `/api/v1/onboarding/registrations/complete` with purpose-bound verified proof, request binding and a new-user password or authenticated existing-user session | 201 with safe tenant/membership references. 2.8 internal foundation only.                                                                                                                                              |
| Start controlled onboarding | Future platform POST `/api/v1/platform/tenant-onboardings` with company details, owner email and idempotency key                                                   | 201 pending. Platform authorization and MFA in 2.11, delivery in 2.10.                                                                                                                                                 |
| Manage tenant invitations   | Protected GraphQL `tenantInvitations(cursor)`, `createTenantInvitation`, `revokeTenantInvitation` and `replaceTenantInvitation`.                                   | Paginated safe metadata or a mutation result. Scope comes from the current session. Live issuance requires reviewed delivery and abuse controls.                                                                       |
| Accept invitation           | POST `/api/v1/onboarding/invitations/accept` with token in body and current authenticated session                                                                  | 200 with safe membership reference after commit. Existing verified identities exercise the internal path in 2.8. New users require 2.9, live email delivery requires 2.10, and controlled initial owners require 2.11. |

Use bounded DTOs, exact browser Origin and CSRF rules, explicit client kind,
browser cookies and native bearer transport separation, no-store and
secret-free errors. GraphQL uses protected context and the established
mutation CSRF rule. Invitation/registration proofs stay outside GraphQL
variables and authorization headers. Reject foreign or hidden management IDs
with a generic 404 and unauthorized managers with 403. For authenticated
redemption, return one generic `INVITATION_UNAVAILABLE` 404 for stale, invalid,
consumed or wrong-recipient proof. A caller with independent authorization and
the same operation key may reconcile a previous success through a safe receipt.
Use 400 for malformed input, 401 for absent/invalid session, 409 for an
authorized slug/intent/state conflict, 429 with Retry-After on admission denial
and 503 for temporary dependency or transaction pressure. Public registration
acknowledgements stay uniform across existing and unknown accounts.

Use bounded, distributed admission **before** lookup, expensive hashing or
delivery. Apply per-IP, actor, tenant and HMAC mailbox or invitation dimensions as
appropriate, with bounded TTLs, per-tenant outstanding invitations and resend
cooldown. Apply a global key budget, no raw identifiers and no unbounded replay
queue. Fail closed for issuing and consuming security-sensitive operations on
admission-store failure. Tune thresholds against abuse and capacity with owner
approval. Same actor/scope and same idempotency key with different intent yields
409 only after authentication or proof. Successful stable receipts contain no
secrets and retries do not extend token expiry.

## Proposed implementation sequence

Retain the nine labels. Build the persistence and privileged operation
boundaries before enabling internal workflows. Initial-owner invitation storage
can land in 2.8.2, then 2.8.5 introduces the controlled request contract, 2.8.6
supplies invitation lifecycle, and 2.8.7 composes activation. No live platform
route is needed to complete that foundation.

| Subtask                       | Dependencies and deliverable                                                                                                         | Automated verification and acceptance criteria                                                                                                             | Security boundary and exclusions                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 2.8.1 Architecture and rules  | Merged 2.7. This proposal, merge reconciliation and roadmap.                                                                         | Verify repository and CI evidence, document links, formatting and docs-only diff. Owner approves business rules and access-path direction.                 | Architecture only. No schema or API implementation.                                                                          |
| 2.8.2 Schema and migration    | Approved 2.8.1. Add invitation schema, essential constraints and default-deny RLS, plus guarded test access when needed.             | Real upgrade and fresh deploy, exact history, partial unique and composite FK checks, invalid transitions, no broad ACL.                                   | Add only authorized persistence. Runtime capability additions need explicit review. No handlers.                             |
| 2.8.3 Secure provisioning     | 2.8.2 and approval of precise role, write and audit paths. Transactional pending-tenant and first-owner activation service.          | Existing catalog drift, rollback after each write stage, eligibility, owner race, no half-active tenant, role/verifier negatives.                          | Controlled operations or reviewed constrained capability. No new privileged Nest client, platform endpoint or default owner. |
| 2.8.4 Self-service foundation | 2.8.3 and identity/password contracts. Validate intents and complete against an injected trusted Task 2.9 proof interface.           | Canonical duplicates and concurrent email/slug contention, password/hash limits, existing-account linking, audit and failure/idempotency. Test-only proof. | Public registration unavailable. No proof issuer, email, recovery or automatic session issuance.                             |
| 2.8.5 Controlled foundation   | 2.8.3, invitation schema and typed platform port design. Pending tenant plus initial invite command and audit contract.              | Verified-principal test doubles, reject tenant-admin impersonation, duplicate handling and atomic pending creation/rollback.                               | Real platform integration belongs to 2.11. Schema for its principal stays with that task.                                    |
| 2.8.6 Invitation management   | 2.8.2 and current trusted RBAC. Issue, list, revoke, replace and metadata projection.                                                | Delegation matrix, cross-tenant ID access, digest secrecy, expiry/per-tenant quota, concurrent replace/revoke and retries.                                 | Test-only delivery sink. No email/outbox or member role-management expansion.                                                |
| 2.8.7 Invitation acceptance   | 2.8.3, 2.8.5, 2.8.6 and approved recipient/privilege path. Atomic membership, role and consumption for existing verified recipients. | Parallel redemption, expiry/revoke/replace races, changed email, disabled recipient/issuer, owner activation, rollback and safe receipt.                   | No token-only login, email verification bypass, reinstatement or automatic tenant switch.                                    |
| 2.8.8 API integration         | 2.8.4–2.8.7 and reviewed route manifest. Protected adapters using the same core services.                                            | REST/GraphQL parity, negative tenant/role checks, transport and CSRF/CORS, leakage, limits and outage.                                                     | Integrate only fully authorized operations. Deferred public/platform flows stay absent.                                      |
| 2.8.9 Final acceptance        | Completed in-scope subtasks, owner review and green hosted CI. Repeat both database paths and update docs.                           | Preserve all 497 baseline intents, run new real integration cases and quality gates, record exact counts and hosted revision.                              | Local acceptance and merge use their respective evidence. Production release prerequisites still apply.                      |

## Permanent migration and integration acceptance

1. **Existing database upgrade.** Use a separately isolated representative
   database with the six approved historical migrations, restricted roles and
   synthetic records. Verify database identity, effective login, ledger and
   file hashes, schema and representative data before migrating. Apply only
   forward migrations with the restricted migrator. Assert preservation of
   historical checksums and records and compare reviewed expected schema
   changes. Run policy, grants, ownership and runtime identity checks using
   actual runtime, migrator and fixture logins.
2. **Fresh database deployment.** Execute the actual hosted preparation
   script and ordinary deploy on owned empty PostgreSQL 18 targets. The four
   pinned migrations remain the controlled administrator phase. The historical
   four-row checks, role preparation and ownership transfer stay before
   restricted migration 5 onward. Migration 7 and later belong after 5–6 in
   the existing tree. Review each for DDL within owned schemas, no unexpected
   cluster/database privilege dependency and safe target-aware data work
   under FORCE RLS. Use Prisma bookkeeping and assert exact ordered,
   finished/checksummed rows, then a no-op redeploy. A migration needing
   additional setup returns to design review.
3. **Interruption and refusal.** Check unexpected files/roles, either target
   already initialized, a failure after the first target commits, and
   concurrent/repeated initialization. Assert no accidental privilege
   adoption, no manual ledger repair and no automatic reset. Retain evidence
   on partial state and use approved recovery. Exercise only owned disposable
   resources for destructive failure cases.
4. **Restricted integration and hosted CI.** Test exact RLS policy and ACL
   changes, cross-tenant access, concurrent owner and invitation operations,
   auth regression, pool leakage, fixture development CONNECT denial, default
   privileges, function ownership/ACL, and runtime schema-verifier failures.
   Run offline, real PostgreSQL, marked Redis, authentication and applied
   lookup checks. Existing fixture bootstrap grants, the six-row ledger test
   and the applied lookup probe's pinned catalog/history will require targeted
   expectation updates as schema changes. Keep their original verification
   intent and update the expected manifest with each forward migration.
   Require all hosted jobs on the candidate revision before merge. The
   historical bootstrap script needs no Task 2.8.1 change.

Task 2.7 production conditions carry forward, including the recorded dependency
advisory, HTTPS/Secure-cookie verification, trusted hosting and proxies,
compromised-password screening, client credential-mutation coordination and
operational acceptance. Local HTTP browser evidence is scoped to that setup.

## Implementation boundary and remaining decisions

Task 2.8.2 represents a member invitation's role through the existing
`(tenantId, code)` key rather than introducing a role ID and code pair.
The Prisma association and composite FK bind the invitation to exactly one
predefined role in its tenant. Issuer and revoker reference the same-tenant
membership and its user. Acceptance metadata references a same-tenant
membership. This schema does not establish recipient identity or grant a role.

Both invitation kinds appear in the enum. The kind check currently refuses
`INITIAL_OWNER` rows because the platform principal and its attributable
identifier are still undefined. A forward migration can add its issuer
relation and seven-day rule once Task 2.11 defines that identity. The schema
includes the pending initial-owner unique index as a future invariant.

The table starts with ENABLE and FORCE RLS and no application grants or
policies. The guarded test tool grants only SELECT, INSERT and UPDATE and adds
one test-only policy. The lifecycle trigger is SECURITY INVOKER and checks
expiry against the database wall clock during the row update. Later
acceptance must still check the wall clock after its ordered locks, confirm
the verified recipient and grant membership and role atomically.

Before approving 2.8.3, review the exact command, role, grant, policy and
actor-proof matrix for pending creation and first-owner activation. Any
additional role or SECURITY DEFINER function requires separate approval.
Other open decisions include reserved slugs and legal entity deduplication,
invitation quotas and cooldowns, retention, pending-tenant closure and
replacement, and how Tasks 2.9–2.11 bind proof, deliver secrets and revalidate
operator authority.

## Task 2.8.3A secure provisioning capability

**Status** Security design approved on 2026-12-02 for strictly test-only
implementation. Task 2.8.3B was separately authorized and is implemented
and locally accepted by the owner at 547 tests in 34 suites.
Production provisioning capabilities remain unapproved. Task 2.8.2 is locally
accepted at 521 tests in 33 suites. Hosted CI and merge remain pending.

The approval requires test-only proof minting, verification of the actual
fixture login and database on the caller transaction, isolation from the
production module graph, and proof binding to the exact operation, actor and
target. Preserve the standalone bootstrap and existing role-provisioning
behavior.

### Recommendation and access-path comparison

Build the transaction contract in 2.8.3B and exercise it with the existing
guarded fixture login on `hanoflow_test`. Give production runtime and bootstrap
zero additional privileges. Keep the transaction core outside the normal Nest
module graph and callable only by the isolated test harness in this slice.
This delivers a real PostgreSQL implementation of the invariant with the
production entry point still unavailable.

| Path                                | Current boundary and decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transaction-scoped SECURITY INVOKER | An invoker retains the caller's role and RLS. Transaction-local settings can scope existing authority. Any SQL running as the same role can set them. Runtime has no Tenant INSERT, Tenant UPDATE(status), Membership INSERT or role-catalog INSERT. Adding those grants behind a caller-set flag would expand the runtime SQL threat boundary. Use invoker statements through the existing guarded fixture in 2.8.3B.                                                                               |
| Existing controlled bootstrap       | The standalone command verifies its connection, uses `SET LOCAL ROLE hanoflow_bootstrap` and calls `RoleProvisioner.provisionIn(tx, tenantId, correlationId)`. Reuse that transaction-taking core and catalog constants. Calling the CLI as a child or a separate database transaction would break atomicity. Its existing grants permit role and mapping initialization, not pending creation, membership creation or status activation. Preserve its current role and CLI behavior.                |
| Narrow SECURITY DEFINER             | A dedicated non-table-owner NOLOGIN, NOINHERIT, NOBYPASSRLS function owner could carry exact grants and FORCE RLS policies. A function available to runtime SQL still needs to verify its action proof independently. A tenant ID, user ID, correlation ID or GUC alone supplies no independent authority. Consider this path only if a later reviewed online flow needs an atomic write set unavailable to existing identities. There is no proposed function signature or EXECUTE grant in 2.8.3B. |

The eventual least-privilege choice is to keep catalog bootstrap in the
controlled process where possible, then approve only the missing write path
for an independently provable operation. Consider a controlled invoker
boundary for an isolated operational command with approved operator proof.
Consider a definer for an online path only when both the database-facing proof
and the exposure to arbitrary SQL can be reviewed. Keep migration credentials
out of all normal request handling in either design. Re-review the access-path
choice when Task 2.9 or 2.11 supplies the real proof contract.

### Two distinct commands and actors

| Command                                      | Trusted input and authorization                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Durable outcome                                                                                                                                                                                                                                                                               |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createPendingIn(tx, authorizedIntent)`      | A server-minted, single-purpose authorization bound to a preallocated tenant UUID, normalized name and slug, actor identity and server correlation ID. In 2.8.3B only the test harness mints this for its owned synthetic identities. A future self-service path binds the verified, authenticated claimant and approved normalized registration intent. A controlled production start requires the typed Task 2.11 operator and action authorization.                                                                              | Insert exactly one PENDING tenant and its `tenant.onboarding_started` audit. No member, invite, roles or ACTIVE status. A pending tenant may remain ownerless. A future controlled start will create the initial-owner invitation in the same transaction through a separately approved flow. |
| `activateFirstOwnerIn(tx, authorizedIntent)` | Bind the operation to one pending tenant UUID and one exact User UUID, together with actor, proof purpose and correlation. The 2.8.3B test harness supplies proof only for its own synthetic user and tenant. Future self-service requires the Task 2.9 mailbox-purpose proof plus the approved existing-user session proof, or the approved new-user completion flow. Future controlled acceptance also needs the typed invitation and operator bindings, current recipient/session proof and valid delivery under Tasks 2.9–2.11. | Validate eligibility and pristine pending state, initialize the exact catalog, insert a new ACTIVE Membership and unremoved OWNER grant for that user, update PENDING to ACTIVE and append matching audit rows atomically.                                                                    |

These are internal transaction methods with no route or callable SQL entry
point. The transaction orchestrator validates a privately minted proof by
object identity and checks its scope and lifetime.
Keep proof construction out of the core and any application provider.
The test issuer belongs under `test/` and must require the guarded fixture
identity and run-owned IDs for each specific operation. Check the actual
caller transaction uses the same fixture identity and exact test database.
Reject copies and
unrecognized proofs before SQL. Derive IDs, values and actor from the proof
binding and current rows. Headers, DTOs, caller-supplied audit fields,
transaction-local settings and ordinary tenant ADMIN or OWNER permissions
provide no provisioning authorization.

A future self-service caller can compose both commands with registration
proof consumption in one caller-owned transaction, with no intermediate
pending commit. A future controlled flow can commit a pending request before
acceptance. Only its scoped acceptance path can activate it. The self-service
limit of three is a Task 2.8.4 concern. Count immutable self-service origin
and creator attribution under the User lock. Existing membership or OWNER
counts cannot tell who created the company.

### Database identities, columns and RLS

The following matrix specifies the exact application statements for the
proposed core. These are **statement limits for the core**, not proposed
grants to the fixture or runtime. The existing test fixture role already has
broader test-only DML on the listed tables. The 2.8.3B test must prove it cannot
connect to development. The production grant delta, policy delta and role
membership delta are all empty.

| Relation                                          | Pending creation                                                                                                                                                                                                                   | Activation                                                                                                                                                                                                                                       |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `User`                                            | Test harness uses one known fixture identity. The core does not discover users by email.                                                                                                                                           | SELECT `id, status, emailVerifiedAt` for the intended owner and take a row lock by ID. A role using a locking read needs UPDATE on at least one column. The existing lock-only `UPDATE(id)` pattern uses an immutable-ID trigger. No User write. |
| `Tenant`                                          | INSERT `id, name, slug, status, updatedAt` with fixed PENDING and database defaults for other fields. Return `id`. A same-intent fixture replay may SELECT `id, name, slug, status` only after resolving the authorized tenant ID. | SELECT `id, status` under FOR UPDATE. UPDATE `status, updatedAt` on that ID with an old-state PENDING predicate and complete owner check. Return `id`.                                                                                           |
| `Permission`                                      | None.                                                                                                                                                                                                                              | SELECT `code, scope` for the closed five TENANT codes.                                                                                                                                                                                           |
| `Role`                                            | None.                                                                                                                                                                                                                              | SELECT `id, tenantId, code, templateVersion, status`. INSERT `tenantId, code, name, updatedAt` with existing version/status defaults. Return `id`.                                                                                               |
| `RolePermission`                                  | None.                                                                                                                                                                                                                              | SELECT and INSERT `tenantId, roleId, permissionCode, scope`. Require exactly five OWNER mappings and four ADMIN mappings, with the other five templates mapped to zero.                                                                          |
| `Membership`                                      | None.                                                                                                                                                                                                                              | SELECT existence by `tenantId`, and project `id, tenantId, userId, status` when checking the new owner. INSERT `tenantId, userId, status, updatedAt` with ACTIVE and database defaults. Return `id`.                                             |
| `MembershipRole`                                  | None.                                                                                                                                                                                                                              | SELECT `tenantId, membershipId, roleId, removedAt` for the new grant and enforce the empty precondition. INSERT `tenantId, membershipId, roleId, grantedByUserId`. The first-owner system grant has a null granting actor.                       |
| `AuditEvent`                                      | INSERT `tenantId, actorUserId, scope, action, targetType, targetId, outcome, correlationId, metadata` with fixed event and attribution.                                                                                            | Same insert columns for fixed activation events. No audit read, update or delete in either command.                                                                                                                                              |
| `TenantInvitation`, sessions, credentials, tokens | No access.                                                                                                                                                                                                                         | No access. Future proof validation and consumption require their own reviewed access.                                                                                                                                                            |

The existing table and schema owners remain `hanoflow_migrator` and the
database owner remains the existing administration identity. The fixture
uses its existing exact-database policy. The catalog bootstrap policies for
`hanoflow_bootstrap` already scope role access by the bootstrap tenant and
restrict writes to PENDING tenants. This scope is a trusted-process setting,
so it does not authorize a runtime request. The activation core should
run the catalog check with explicit tenant predicates even when the test
fixture policy can see other test rows. The current catalog helper selects
whole Role rows. Narrow that read to the listed fields while preserving its
current result and validation for the standalone bootstrap caller.

A future production capability needs endpoint-specific access. Creation
would have a Tenant INSERT policy with WITH CHECK for the independently
authorized fresh UUID and PENDING status, and a fixed audit INSERT path for
that UUID and actor. Activation would need a Tenant SELECT policy for that
exact target and an UPDATE policy with USING for PENDING and WITH CHECK
for ACTIVE on the same ID. The User locking read would expose only the
bound owner's eligibility columns. Membership and role-grant INSERT policies
would tie the tenant, bound user, new membership and fixed OWNER role to the
validated proof. Role/mapping writes would be allowed only for the exact
pending target and the closed catalog. Audit policy would pin the event types,
scope, IDs, attribution and shape. Predicate lookups must avoid recursive RLS
dependencies. This is a target policy shape. A concrete proof source, role
matrix and nonrecursive SQL policy review precede any grant.

If a definer is later selected, provision its dedicated owner in a separate
approved cluster operation. It must have no login, owner-level table access,
schema CREATE at runtime, BYPASSRLS, elevated attributes, or membership
available to runtime, fixtures or PUBLIC. Pin exact function owner, fixed
search path, definitions and ACL. Revoke PUBLIC/default EXECUTE. Review any
temporary deployment-only schema privilege needed for ownership transfer and
revoke it before acceptance. The restricted migrator cannot CREATE ROLE.
Any new cluster role, role membership, bootstrap step or privilege therefore
requires separate approval. 2.8.3B needs none.

### Transaction, audit and failure behavior

Use READ COMMITTED and existing acquisition, statement, lock and transaction
budgets. Use a single bounded transaction. Lock the intended User before the
Tenant. A future session proof must preserve User → Session → sorted Tenant
→ Membership → RefreshToken, and order additional invitation or proof locks
with the code that owns those credentials. Acquire the tenant write lock
on first access. Keep all state checks and writes short and local. No hashing,
email, Redis, external I/O or cross-process transactions inside the locks.
For a self-service composition, take the existing claimant's User lock
before calling either command. A future new-user path serializes on canonical
email uniqueness and binds its own inserted identity in the same transaction.

After both locks, recheck the current User is ACTIVE and verified, confirm
Tenant is PENDING and require an empty membership history for the tenant.
Fail on any existing member, including a suspended or removed member.
Existing templates may be empty, or all seven may already be present and
exactly match the ACTIVE version-1 catalog. Reject partial or drifted
catalogs for explicit reconciliation, rather than interpreting them as
authorization to repair. Call the catalog core on the same transaction,
validate its final rows, add the first membership and grant, and require
the final owner predicate before changing status. For an existing pending
tenant, rollback preserves the row and its original catalog. In a same-tx
composition it also removes the just-created tenant.

The following sketches the final conditional write for the fixture
transaction. Bound parameters are verified IDs. A zero-row result is a
failed invariant and rolls the whole transaction back.

```sql
-- Pending creation uses its own authorized intent and writes its audit before commit.
INSERT INTO public."Tenant" (id, name, slug, status, "updatedAt")
VALUES ($1::uuid, $2::text, $3::text, 'PENDING', clock_timestamp())
RETURNING id;

-- Illustrative only. The User and Tenant locks precede these statements.
UPDATE public."Tenant" AS t
SET status = 'ACTIVE', "updatedAt" = clock_timestamp()
WHERE t.id = $1::uuid AND t.status = 'PENDING'
  AND EXISTS (
    SELECT 1
    FROM public."Membership" AS m
    JOIN public."User" AS u ON u.id = m."userId"
    JOIN public."MembershipRole" AS mr
      ON (mr."tenantId", mr."membershipId") = (m."tenantId", m.id)
    JOIN public."Role" AS r ON (r."tenantId", r.id) = (mr."tenantId", mr."roleId")
    JOIN public."RolePermission" AS rp
      ON (rp."tenantId", rp."roleId") = (r."tenantId", r.id)
    WHERE m."tenantId" = t.id AND m.id = $2::uuid AND u.id = $3::uuid
      AND u.status = 'ACTIVE' AND u."emailVerifiedAt" IS NOT NULL
      AND m.status = 'ACTIVE' AND mr."removedAt" IS NULL
      AND r.code = 'OWNER' AND r.status = 'ACTIVE' AND r."templateVersion" = 1
      AND rp.scope = 'TENANT' AND rp."permissionCode" = 'tenant.ownership.manage'
  )
RETURNING t.id;
```

Write audits in the same transaction. Use a named verified user for
`tenant.onboarding_started` and `tenant.activated` on self-service or its
synthetic test equivalent, and tenant-scoped IDs with the server correlation.
Retain the fixed `tenant.roles_provisioned` system event when roles were
inserted. Record the initial OWNER grant as a fixed system
`tenant.role_assigned` event tied to the actual membership and role code,
correlated with the named activation event. Use `INSERT` without a returned
AuditEvent row. Task 2.11 must add a typed operator audit attribution path
before controlled operations can execute. Never alias a platform operator to
a tenant User or treat missing attribution as a system event. Exclude email,
proofs and raw secrets from audit and errors.

The User lock serializes eligibility transitions that follow the documented
global lifecycle contract. The Tenant lock serializes two activation attempts
and makes the second re-read current status before writing. The unique slug
and row ID arbitrate concurrent creation. Existing membership and active
role-grant uniqueness protect against duplicate inserts. Return controlled
conflict or retryable contention errors after rollback. Do not infer success
from a slug collision or an already-active tenant. A future caller can
reconcile an ambiguous commit only with an independently authorized and
durably bound operation receipt. The core creates no general receipt ledger
and does not blindly retry.

### Threat model and verification

PostgreSQL enforces role/column ACLs, FORCE RLS, composite FKs, uniqueness,
row locking and atomic commit. The proposed SQL checks exact eligibility at
activation. The trusted caller must establish and bind the actor proof,
normalize inputs, follow lock order, verify the catalog and authorize any
proof consumption. This provides a service invariant, not a database-wide
constraint against arbitrary fixture or owner SQL. Subsequent global
user/email lifecycle writers must preserve the last eligible OWNER check
under the established lock order.

- **Forged context and arbitrary arguments.** Test wrong purpose, copied
  proof, tenant or user substitution, stale proof and caller-supplied actor.
  Keep proof-free methods absent from the Nest application. Run real SQL as
  runtime and bootstrap to show a forged GUC cannot acquire new write ACLs.
- **Cross-tenant and privilege escalation.** Every query is scoped to the
  bound UUID and all inserted same-tenant references are composite.
  Verify wrong-tenant IDs, foreign membership/role IDs and non-PENDING targets
  fail without writes or audits. A compromised shared runtime still has its
  existing SQL rights and can attempt to forge context inside those rights.
  This slice gives it no pending CREATE or activation write, no new role
  membership and no new privileged callable entry point. A compromised
  controlled migrator/administrator remains outside the trusted boundary.
- **Duplicates, races and rollback.** Use independent PostgreSQL connections
  for same and different slug creates, two owners racing for one tenant,
  activation versus locked eligibility change, and bounded lock contention.
  Fail after role initialization, membership/role grant and audit insertion,
  then assert full rollback. Also exercise preprovisioned matching catalog,
  catalog drift, existing membership, inactive/closed tenants and clean
  repeated calls.
- **Runtime verifier.** Keep the authenticated lookup exception as the only
  executable definer. Explicitly reject effective Tenant INSERT,
  UPDATE(status/updatedAt), Membership INSERT and Role/RolePermission INSERT,
  including column and inherited grants. The existing verifier already
  rejects those grants. Extend the rollback-only negative matrix to exercise
  them and forged contexts. Keep the exact invitation ACL, policy and trigger
  checks and add a real verifier test for unauthorized EXECUTE on a
  synthetic definer. No new permitted function or privilege expectation.

### Task 2.8.3B implementation and verification

- Add `src/modules/onboarding/tenant-provisioning.service.ts` as the
  internal transaction core with explicit collaborator injection and a
  narrow proof-verification interface. Keep it out of `AppModule` and
  the normal dependency graph. Reuse the existing catalog and
  `src/modules/authorization/role-provisioner.service.ts`, with the scoped
  Role projection described above. Extend `src/modules/audit/tenant-audit.writer.ts` only
  for the two fixed onboarding actions and reuse its system grant event.
- Add `test/tenant-provisioning.database-spec.ts` and a test-only proof
  harness under `test/fixtures/`, using the existing guarded fixture helper
  and owned IDs. `scripts/database-negative-check.mjs` covers effective
  privilege, forged context and unauthorized function access. The application
  test checks that Nest cannot resolve the core and the registration route is
  absent. The existing runtime verifier already detects the injected faults.
- Run real PostgreSQL 18 verification both from a representative
  six-migration data snapshot upgraded to migration 7 and from a fresh
  actual CI bootstrap. Compare data, ACLs, ownership and exact checksums of
  all seven migrations, confirm no-op deploy and retain interruption and
  refusal safeguards. Run all 521 baseline tests plus new cases with real
  PostgreSQL, Redis, authentication and applied indexed lookup. Run the
  quality gates and require hosted CI before merge. Scope adds no SQL
  migration, production database grant, cluster role, dependency or
  historical bootstrap change.

Local acceptance passed 547 tests in 34 suites, including 25 new real
PostgreSQL cases. The PostgreSQL and Redis job paths ran on owned alternate
loopback ports in a scratch copy after the Linux image downloads stalled.
Only target literals and the Redis test project name needed adaptation.
The executed SQL, migration files, provisioning core and security policies
matched the working tree. The later hosted Linux workflow passed on checkpoint
`290c707` in run 47392069001, with PR #7 still open and unmerged.

Migration 7 still refuses `INITIAL_OWNER` rows. Keep public and production
self-service, controlled initiation, first-owner activation and invitation
redemption unavailable in 2.8.3B. Later approval gates are the Task 2.9 proof and
identity rules, Task 2.10 secret delivery and Task 2.11 typed platform authority.

## Task 2.8.4A self-service security and persistence design

**Status** Task 2.8.4A approved on 2026-12-05. The clean
`feature/tenant-onboarding` checkpoint `290c707` contains implementation
`a8978ec` and the corrective test commit. Hosted run 47392069001 passed
`checks`, `database` and `redis` on that revision. PR #7 remains open and
unmerged. The baseline is 547 local tests across 34 suites and seven unchanged
migrations. The earlier local run used a Windows scratch copy on alternate
ports. The hosted result is separate evidence for the committed Linux run.
[PR #7](https://github.com/moatazbellehghraba-del/hanoflow-backend/pull/7) · [Hosted CI](https://github.com/moatazbellehghraba-del/hanoflow-backend/actions/runs/47392069001)

### Creator record and quota

A nullable immutable creator and origin on Tenant would save a join. It
would also put attribution beside ordinary tenant reads and require separate
receipt storage or more Tenant columns for retry reconciliation. Prefer a
dedicated `SelfServiceCompanyCreation` record as both immutable creator
attribution and the narrowly scoped completion receipt.

| Field or constraint                   | Proposed contract                                                                                                                                         |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tenantId` UUID primary key           | FK to Tenant.id, ON UPDATE/DELETE RESTRICT. Exactly one self-service receipt per tenant.                                                                  |
| `creatorUserId` UUID required         | FK to User.id, ON UPDATE/DELETE RESTRICT. The verified creator at completion.                                                                             |
| `attemptId` UUID unique, required     | Server-generated registration attempt identifier bound by the proof. It carries no authentication authority.                                              |
| `completedAt` timestamptz(3) required | Database-generated completion time.                                                                                                                       |
| Creator index                         | B-tree on `(creatorUserId, tenantId)` supports creator lookups and bounded quota counts.                                                                  |
| Immutability                          | Insert-only capability. Proposed SECURITY INVOKER trigger rejects UPDATE and DELETE. Keep FK references restricted and verify trigger execution and ACLs. |

A receipt establishes self-service origin. Controlled onboarding will have
its own approved attribution path. Absence of a receipt means historical
or otherwise unattributed origin, so existing tenants stay untouched and
are excluded from this quota. Never infer creators from current OWNERs,
membership history, or audits. Ownership transfers, membership removal,
tenant suspension and user deactivation preserve the receipt. User
deactivation blocks future creation and leaves existing attribution intact.

The approved default for `SELF_SERVICE_COMPANY_LIMIT` is `3`. Task 2.8.4C
must propose a reasonable upper bound and obtain review before finalizing
the configuration. Coordinate approved changes across callers. Reserve capacity by locking the exact
User row before the indexed, bounded count. Count committed self-service
receipts for that creator and stop once the configured limit is reached.
Read after locking under READ COMMITTED. Every writer of this receipt must
take that same lock, so a concurrent request sees the prior committed
receipt or the capacity returned by rollback. A lower limit gates new
creation without changing existing companies. A higher limit permits
more creation on subsequent attempts.

The owner approved counting all completed self-service receipts, including
CLOSED companies. Ownership transfers, membership removal, and suspension
release no capacity. Historical companies without verified receipts and
controlled onboarding are excluded. Retain receipts initially, with formal
retention and erasure review before production.

### Proof and identity flows

Normalize company details before issuing the attempt. Trim the name, require
1–200 characters and reject controls. Require a lowercase ASCII slug,
1–100 characters, with alphanumeric segments separated by single hyphens.
Use the existing PostgreSQL canonical email algorithm and bytewise equality.
Bind the server-minted proof to the exact registration-completion purpose,
attempt UUID, canonical email, normalized name and slug, preallocated tenant
UUID, identity branch, expiry and verification version. For an existing
account bind the exact User and current Session IDs plus context version.
For a new account bind a server-allocated User UUID and fresh mailbox proof.
A password is supplied at completion, hashed with the existing bounded
policy outside database locks, and never placed in proof, receipt or audit.
A wrong purpose, copied or substituted test proof, expired proof, stale
session or changed eligibility fails closed.

- **Existing ACTIVE verified user.** Require current authentication as that
  user and purpose-specific mailbox proof. Revalidate the persisted identity
  and session under lock. Keep credentials, memberships and session state
  intact except for the new company's membership.
- **New user.** Require fresh mailbox proof and the chosen password. Create
  the ACTIVE verified User and its PasswordCredential atomically with the
  company. PostgreSQL's existing canonical-email unique constraint arbitrates
  same-address races. A uniqueness loss rolls back all writes and requires
  the authenticated existing-user flow. It never updates the winning account.
- **Existing PENDING user.** Direct the claimant to the separately reviewed
  2.9 completion flow. SUSPENDED and DEACTIVATED users remain ineligible.
  Public acknowledgements remain uniform to preserve account privacy.
- **Slug collision.** The existing global unique slug constraint arbitrates
  races, including closed tenants. Roll back and return a conflict only to a
  proven claimant. A different slug needs a newly bound intent.

### Exact transaction order and retry semantics

1. Validate the proof envelope and inputs, resolve candidate identity without
   treating lookup as authentication, and hash only on the new-user path
   before taking contested locks. Bind the successful hash privately to
   that exact new-user completion.
2. In one READ COMMITTED transaction, lock User first. For a new identity,
   INSERT User under canonical uniqueness to obtain the equivalent exclusive
   write boundary, then insert the prepared credential. On the existing
   path lock Session next and recheck identity, verification and session
   consistency. Resolve any receipt by the bound attempt and creator. Lock
   or reserve the purpose-specific proof row after User and Session, before
   Tenant locks, and recheck expiry using database wall time. Task 2.9 must
   adopt this order for its proof writers or return it for review.
3. Count the creator's receipts under the User lock. Invoke the existing
   test-only `createPendingIn` and `activateFirstOwnerIn` in the same
   transaction with distinct operation authorizations derived from the
   same validated intent. Preserve ordered Tenant and Membership locking
   and the existing eligible OWNER check. Insert the completion receipt
   and consume the proof within this transaction. Pending creation, role
   initialization, owner assignment and activation audits are correlated.
   The verified creator is the named actor on creation and activation.
   The catalog and initial grant retain their approved system attribution.
4. Return only safe committed tenant information. On any validation, lock,
   uniqueness, quota, audit or write failure abort the whole transaction,
   including receipt and proof consumption. Retain 750 ms lock, 1 s
   acquisition, 2 s statement and 5 s transaction budgets. Post-commit use
   existing login or existing session, followed by explicit tenant
   selection using its established credential and context contract.

An exact replay can recover a receipt only after independently revalidating
the claimant and the original attempt binding. A consumed proof or attempt
UUID alone is insufficient. Compare the trusted original intent retained by
2.9 before returning a prior result. A new-user retry after an ambiguous
commit signs in as the newly created account and uses an approved receipt
reconciliation path. Never infer success from an existing slug, email or
owner membership. Keep conflict and transient errors controlled and preserve
the caller's responsibility to abort on any core error.

### Task 2.8.4B persistence boundary

Implemented, locally verified and locally accepted after source review on
2026-12-05 with 567 passing tests across 35 suites, including
20 new persistence cases. Fresh deployment and the seven-to-eight upgrade
matched schema and security catalogs. The upgrade preserved existing records
and inserted zero historical receipts. These results used a Windows scratch
copy and isolated alternate ports. Exact hosted Linux CI and merge remain
pending for 2.8.4B. Production provisioning and receipt access remain
unauthorized. Task 2.8.4C has not started.

The creator-index test demonstrates index usability with sequential scans
disabled. Production performance remains unmeasured. The referenced
identifier-update tests exercise existing immutability protection, and the
migration explicitly declares ON UPDATE RESTRICT. The catalog verifier
checks the specified invariants and the tested drift cases. Detection of
arbitrary catalog changes remains unproven. The initial GraphQL setup
timeout cleared on retry with the original timeout.

Migration 8 adds the receipt with the approved keys, creator index and
immutability trigger. `completedAt` records the start of the INSERT statement
from PostgreSQL's `statement_timestamp()`, stored at millisecond precision.
It records neither request start nor transaction commit time. The guarded
fixture can read the row and insert its three UUID fields. PostgreSQL supplies
the timestamp. Receipt test writes roll back. The restricted migrator owns
the table and the SECURITY INVOKER trigger function. Production policies
and grants remain empty.

### Task 2.8.4C review conditions

- Reconcile registration proof row locking with the global lock order and
  Task 2.9 before implementation.
- Require independent claimant authentication and exact original-intent
  verification to reconcile a completed receipt.
- Under READ COMMITTED, take the creator's User lock before a bounded,
  indexed count. Propose a reasonable upper configuration bound for review.
- Roll back identity, credential, tenant, membership, role, receipt, proof
  consumption and audit writes atomically.
- Mint synthetic proofs only under `test/` and test last-slot contention,
  rollback, existing and new identities, and production isolation.

Production execution needs separate approval for an exact RLS and column
matrix covering creator receipt COUNT/INSERT, proof lookup and consumption,
new User/credential creation and the existing provisioning writes. The
migration proposal adds no production grants, policies, roles, privileged
functions or clients. Task 2.9 owns real identity and mailbox proof, Task
2.10 owns delivery, and Task 2.11 owns platform authorization and MFA.
Public registration and INITIAL_OWNER persistence remain unavailable.

Reserved slugs, legal-entity deduplication and the production retention and
erasure policy remain review items before public rollout.
