# HanoFlow — Master Project Roadmap

**Product:** HanoFlow (working name), by HanoLink  
**Snapshot:** 2026-12-02 | **Document version:** 1.2

**Current milestone:** Task 2.8.4B locally accepted after source review, hosted CI and merge pending

**Purpose:** Living roadmap and handoff reference for the founder, ChatGPT, Codex and Claude Code.

## 1. Product vision

Build a subscription-based, multi-tenant delivery-management SaaS for delivery companies, initially in Tunisia. Each company manages its own merchants, couriers, shipments, warehouses, cash collections and settlements. The platform provides a super-admin interface, company dashboard, merchant portal, courier mobile app, public tracking and external developer API. HanoFlow is not initially a consumer food-delivery marketplace.

## 2. How to maintain this document

Use this file as the master planning index, not a replacement for source code, AGENTS.md, architecture decisions, migration history or detailed verification reports. The canonical file is `PROJECT_ROADMAP.md` at the backend repository root. Keep one canonical copy under Git. Update it after every major milestone and before stopping an interrupted task.

Status legend: `[x]` accepted and merged; `[ ]` pending; **IN PROGRESS** partially implemented; **BLOCKED** unresolved prerequisite; **PROPOSED** future scope awaiting approval. A passing probe is not a completed task. Never mark a task complete until the required review, manual acceptance, CI and merge are confirmed. Record actual evidence, not expected results. If reports conflict with the repository, stop and reconcile rather than silently rewriting history.

## 3. Current dashboard

| Phase                  | Status      | Accepted milestones |
| ---------------------- | ----------- | ------------------- |
| 1. Infrastructure      | Complete    | 7/7                 |
| 2. Identity and access | In progress | 7/12 (58%)          |
| 3. Core delivery       | Proposed    | 0/15                |
| 4. Finance             | Proposed    | 0/13                |
| 5. Integrations        | Proposed    | 0/12                |
| 6. Applications        | Proposed    | Not started         |
| 7. Production          | Proposed    | 0/15                |
| 8. Advanced features   | Proposed    | 0/6                 |

The merged baseline is **497 local tests in 32 suites**, 12 application tables and six migrations. The earlier Task 2.7 acceptance includes 85 supplemental HTTP, 40 preflight/security and 35 real-browser assertions. All three hosted jobs passed on the final PR revision before merge. The dashboard counts merged milestones.

## 4. Confirmed technical architecture

| Component       | Decision                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------- |
| Backend         | NestJS, strict TypeScript, modular monolith                                                 |
| Database        | PostgreSQL, Prisma ORM, native UUIDs, UTC timestamps                                        |
| APIs            | GraphQL internal; REST authentication and external integration                              |
| Jobs            | Redis and BullMQ, separate owned clients                                                    |
| Repositories    | Separate backend and frontend Git repositories                                              |
| Quality         | Jest, Supertest, ESLint, Prettier, GitHub Actions                                           |
| Tenancy         | Global users, tenant memberships, shared tables, composite tenant constraints and FORCE RLS |
| Authentication  | Argon2id, PostgreSQL-backed opaque access/refresh credentials                               |
| Authorization   | Predefined multi-role membership RBAC, resource policies, default deny                      |
| Frontend/mobile | Not finalized; React/Vite/Apollo and React Native/Expo are candidates                       |

### Local environment

- Backend: `D:\HANO LINK PROJECTSSSSS\HanoFlow or HanoShip\hanoflow-backend`.
- Portable Node 24.22.3, npm 11.19.1: `C:\dev-tools\node24`. Activate per PowerShell session: `$env:Path = "C:\dev-tools\node24;$env:Path"`.
- Preserve global Node 22.17.0; no permanent PATH changes.
- PostgreSQL 18.7: loopback 5434; development `hanoflow`, tests `hanoflow_test`. Do not touch unrelated ports 5432/5433.
- Development Redis: loopback 6380. Isolated test Redis: loopback 6381, container `hanoflow-redis-test-redis-test-1`.
- Private backend repository: `https://github.com/moatazbellehghraba-del/hanoflow-backend.git`. Phase 1 tag `v0.1.0`.
- Never put passwords, connection strings, tokens, populated environment files or real customer data into this roadmap.

## 5. Completed work and accepted history

### Phase 1 — Infrastructure

- [x] **1.1** NestJS foundation: versioned REST, validation, safe errors, JSON logs, shutdown, health, CI.
- [x] **1.2** PostgreSQL and Prisma: Docker persistence, guarded test database, readiness, bounded queries; live outage/recovery verification.
- [x] **1.3** GraphQL: Apollo integration, request limits, CSRF, production introspection disabled, safe errors.
- [x] **1.4.1** Redis and queue architecture planning.
- [x] **1.4.2** Redis: bounded readiness client, loopback binding, AOF, noeviction, recovery.
- [x] **1.4.3** BullMQ: producer/worker isolation, retries, retention, graceful shutdown; no production business queues yet.
- [x] **1.4.4** Real Redis/BullMQ acceptance: isolated fixtures, retries, persistence, outages, reconnect and shutdown. 170 tests / 15 suites at Phase 1 closure.

### Phase 2 — Identity and access

- [x] **2.1** Architecture: global account, multiple memberships, globally unique canonical email, controlled and self-service onboarding, multiple owners with at least one eligible owner, opaque sessions, staged RLS, predefined roles, retained history.
- [x] **2.2** User, Tenant, Membership, AuditEvent. Native UUIDs, constraints, restricted deletion, audit scope. 212 tests / 16 suites.
- [x] **2.3** PasswordCredential and Argon2id. Creation 15–128 Unicode code points, maximum 512 UTF-8 bytes, no trimming; 64 MiB, t=3, p=1, bounded hashing concurrency. 258 tests / 20 suites. Common/compromised password screening remains pending.
- [x] **2.4** Session, AccessToken, RefreshToken. Digest-only storage, atomic rotation, strict replay revocation, expiry and audit. 324 tests / 24 suites.
- [x] **2.5** Role, Permission, MembershipRole, RolePermission. Tenant context, trusted proofs, delegation limits, last-owner invariant, transactional tenant selection. 388 tests / 26 suites.
- [x] **2.6** Restricted PostgreSQL runtime, ENABLE/FORCE RLS on all 12 application tables, transaction-local contexts, fixture/bootstrap isolation, insert-only runtime audit, runtime privilege verification. 420 tests / 27 suites (241 offline, 168 PostgreSQL, 11 Redis).
- [x] **2.7** Public authentication APIs and fresh CI database bootstrap correction. PR #6 merged after all three hosted jobs passed.
- [ ] **2.8 IN PROGRESS** Onboarding architecture approved. Invitation persistence is the first implementation slice.
- [ ] **2.9** Email verification, password recovery, expiring single-use action tokens, credential change and session revocation.
- [ ] **2.10** Reliable email delivery, templates, BullMQ retries, durable outbox if needed; no raw secrets in job payloads.
- [ ] **2.11** Separate platform roles, controlled elevated access, MFA and audit.
- [ ] **2.12** Full identity/security acceptance, CI, documentation, lifecycle and tenant-isolation regression tests.

### Applied migration history

| Task | Migration                                         |
| ---- | ------------------------------------------------- |
| 2.2  | `20261126190000_core_identity`                    |
| 2.3  | `20261126200000_password_credential`              |
| 2.4  | `20261126210000_sessions_and_tokens`              |
| 2.5  | `20261126220000_rbac_tenant_context`              |
| 2.6  | `20261127210000_restricted_runtime_rls`           |
| 2.7  | `20261127220000_authentication_credential_access` |

Do not rewrite applied migrations. Both databases have the exact sixth migration; its SHA-256 is `4195005e74266e1c8dcba92dbdcce8c45623be39e0f23d7b4f88fe901bca74a9`.

Migration 7, `20261202140000_tenant_invitation_foundation`, is locally verified
on disposable fresh and upgraded databases. The Task 2.8.2 working tree
has 521 passing tests across 33 suites. Hosted verification remains pending.

## 6. Active handoff — Task 2.8

**Branch** `feature/tenant-onboarding` · **Base** `e81956b` · **Status** Architecture approved. The privileged capability design remains open.

PR #7 remains open and unmerged. The synchronized Task 2.8.3 checkpoint
`290c707` passed `checks`, `database` and `redis` in hosted run 47392069001.
[PR #7](https://github.com/moatazbellehghraba-del/hanoflow-backend/pull/7) · [Checkpoint CI](https://github.com/moatazbellehghraba-del/hanoflow-backend/actions/runs/47392069001)

PR #6 merged at `e81956b4d12c4a3265e779e7062f9ad09fadf004` on 2026-12-02.
Backend CI run 46887571853 passed `checks`, `database` and `redis` on
`a185010`. The initial failure and staged bootstrap correction are recorded
in the Task 2.7 investigation.
[PR #6](https://github.com/moatazbellehghraba-del/hanoflow-backend/pull/6) · [Hosted CI](https://github.com/moatazbellehghraba-del/hanoflow-backend/actions/runs/46887571853) · [Final acceptance](docs/development/TASK-2.7-FINAL-AUTOMATED-REPORT.md)

Verified eligible users may open companies through self-service with an initial
configurable limit of three per user. Controlled onboarding is supported.
ADMIN-to-ADMIN invitations use the existing RBAC ceiling. Each invitation
carries one predefined role, with expiry after 72 hours for employees or seven
days for initial owners. GraphQL handles management and REST handles
registration and invitation credential exchanges. Acceptance leaves the
current tenant selection intact. Membership restoration remains separate.

### Task 2.8 subtasks

| Task   | Deliverable and dependency                                                                                                                                   |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2.8.1  | Architecture and business rules approved.                                                                                                                    |
| 2.8.2  | Invitation persistence and default-deny RLS locally accepted. Hosted CI and merge pending.                                                                   |
| 2.8.3A | Security design approved for strictly test-only implementation.                                                                                              |
| 2.8.3B | Test-only core accepted at checkpoint `290c707` with local and hosted verification. Merge pending.                                                           |
| 2.8.4A | Receipt and quota design approved. Closed companies count, historical and controlled companies are excluded, and retention review precedes production.       |
| 2.8.4B | Immutable receipt persistence implemented, locally verified and locally accepted after source review at 567 tests in 35 suites. Hosted CI and merge pending. |
| 2.8.4C | Not started. Test-only orchestration and quota implementation require separate approval. Production provisioning and receipt access remain unauthorized.     |
| 2.8.5  | Internal controlled onboarding after provisioning. Live platform access requires 2.11 authorization and MFA.                                                 |
| 2.8.6  | Invitation management using current tenant RBAC and guarded delivery fixtures.                                                                               |
| 2.8.7  | Atomic acceptance after provisioning, management and approval of the recipient access path.                                                                  |
| 2.8.8  | Protected REST/GraphQL integration for reviewed operations.                                                                                                  |
| 2.8.9  | Real-service, fresh/upgrade database, security, hosted CI and documentation gates.                                                                           |

Each forward migration requires a representative existing database upgrade
and fresh hosted bootstrap verification. Preserve the four pinned historical
migrations in the administrator phase and apply later migrations as the
restricted migrator. Verify ledger checksums, interrupted initialization safety,
actual restricted privileges, FORCE RLS and green hosted checks before merge.
[Architecture and acceptance plan](docs/architecture/ONBOARDING.md)

The 2.8.3B core reuses the existing seven-role catalog. Local real PostgreSQL
verification covered fresh and upgraded databases on private alternate
loopback ports. The production privilege delta is empty. A real production capability awaits
independent mailbox and identity proof, delivery and platform authority
from Tasks 2.9–2.11 as applicable. The current invitation migration continues
to reject initial-owner rows.

### Security invariants and open debt

- Browser access 10 min, idle 30 min, absolute 12 h; mobile access 10 min, idle 7 days, absolute 30 days. Only successful refresh extends idle. Strict replay revokes session family; client single-flight required.
- Five roles: local admin `hanoflow`, `hanoflow_migrator`, `hanoflow_runtime`, `hanoflow_bootstrap`, `hanoflow_test_fixture`. No privileged application fallback. GUCs are trusted app inputs, not protection against arbitrary SQL compromise. Exactly one approved definer exception; no general weakening.
- Transaction limits: pool 5, statement 2 s, acquisition 1 s, transaction 5 s, lock 750 ms. Preserve approved lock ordering and transactional audit.
- Production deployment remains blocked by reported high dependency advisory GHSA-7mx3-vvmw-hjmv (last known audit also 18 moderate dev findings). Reverify current audit before release; do not silently waive or bypass. Existing Prisma override and install-script protections remain intact.
- Pending decisions: compromised password screening, retention/deletion policy, production origins/proxies, provider selection, phone login and detailed merchant/courier access policies.

## 7. Future roadmap — proposed scope

The following numbering and scope are planning proposals, not authorization to implement. Each phase begins with domain design and approval. All tenant-owned data must inherit isolation, resource authorization, audit and concurrency requirements.

### Phase 3 — Core delivery management

- [ ] **3.1** Business architecture and shipment lifecycle.
- [ ] **3.2** Company settings, branches and operating regions.
- [ ] **3.3** Merchant organizations, contacts and contracts.
- [ ] **3.4** Courier profiles, availability and vehicles.
- [ ] **3.5** Governorates, cities, zones and addresses.
- [ ] **3.6** Warehouse hubs, parcel reception and transfers.
- [ ] **3.7** Shipment creation, validation and import.
- [ ] **3.8** Status transitions and tracking history.
- [ ] **3.9** Pickup requests and collections.
- [ ] **3.10** Dispatch, courier assignments and batches.
- [ ] **3.11** Delivery attempts, proof and failure reasons.
- [ ] **3.12** Returns and merchant handover.
- [ ] **3.13** Tracking identifiers, barcodes, QR and PDF labels.
- [ ] **3.14** Bulk Excel/CSV import/export and assignment.
- [ ] **3.15** Core business end-to-end acceptance.

### Phase 4 — Financial management

- [ ] **4.1** Financial architecture, ledger and integrity.
- [ ] **4.2** Pricing by zone, weight and merchant contract.
- [ ] **4.3** COD collection.
- [ ] **4.4** Courier cash accounts.
- [ ] **4.5** Cash reconciliation and discrepancies.
- [ ] **4.6** Merchant balances.
- [ ] **4.7** Merchant settlements and payment batches.
- [ ] **4.8** Invoices and PDF generation.
- [ ] **4.9** Adjustments, refunds and disputes.
- [ ] **4.10** SaaS subscription billing.
- [ ] **4.11** Tunisian online payment provider integration.
- [ ] **4.12** Financial reporting.
- [ ] **4.13** Financial concurrency and integrity acceptance.

### Phase 5 — Integrations and automation

- [ ] **5.1** External REST API architecture.
- [ ] **5.2** Merchant API keys and scoped permissions.
- [ ] **5.3** Signed webhooks and delivery.
- [ ] **5.4** Reliable background processing.
- [ ] **5.5** SMS notifications.
- [ ] **5.6** Email notifications.
- [ ] **5.7** Push notifications.
- [ ] **5.8** E-commerce integrations.
- [ ] **5.9** Automated shipment imports.
- [ ] **5.10** Public shipment tracking.
- [ ] **5.11** Operational analytics.
- [ ] **5.12** Integration acceptance and documentation.

### Phase 6 — Frontend and mobile applications

- [ ] **6.1** Approve web/mobile stack and repository architecture.
- [ ] **6.2** Design system, localization and accessibility.
- [ ] **6.3** Shared authentication client, session coordination and API integration.
- [ ] **6.4** Platform super-admin dashboard.
- [ ] **6.5** Delivery-company dashboard: shipments, dispatch, merchants, couriers, warehouse, finance, reports and settings.
- [ ] **6.6** Merchant portal: shipments, imports, pickups, labels, returns and settlements.
- [ ] **6.7** Courier mobile app: assigned work, scanning, navigation, proof, COD and offline synchronization.
- [ ] **6.8** Public tracking website with minimal personal data.
- [ ] **6.9** End-to-end UI, mobile and accessibility acceptance.

### Phase 7 — Production and commercial launch

- [ ] **7.1** Hosting and production architecture.
- [ ] **7.2** Managed PostgreSQL and Redis.
- [ ] **7.3** Staging environment.
- [ ] **7.4** Domains, DNS and HTTPS.
- [ ] **7.5** Secret management.
- [ ] **7.6** Backups and restoration tests.
- [ ] **7.7** Monitoring, logs and alerting.
- [ ] **7.8** CI/CD deployment.
- [ ] **7.9** Performance and load testing.
- [ ] **7.10** Security audit and dependency remediation.
- [ ] **7.11** Privacy and retention policies.
- [ ] **7.12** Subscription plans and payment activation.
- [ ] **7.13** Business registration and legal requirements.
- [ ] **7.14** Pilot with real delivery companies.
- [ ] **7.15** Production launch.

### Phase 8 — Advanced features and AI

- [ ] **8.1** Real-time courier GPS tracking.
- [ ] **8.2** Route optimization.
- [ ] **8.3** Intelligent dispatch recommendations.
- [ ] **8.4** ETA, failure risk and volume forecasting.
- [ ] **8.5** Multilingual AI customer support.
- [ ] **8.6** Financial anomaly detection for human review.

## 8. MVP and sequencing

First commercially usable version: secure onboarding, company dashboard, merchant portal, courier app, shipment/pickup/dispatch/delivery/return workflows, warehouse handling, tracking, COD reconciliation, merchant settlements, basic reports/notifications and secure hosting. Advanced AI, sophisticated optimization and extensive integrations can follow the pilot. Start web frontend incrementally after identity contracts stabilize; coordinate feature slices with backend. Proposed timeline from December 2026: internal MVP 5–7 months, commercial pilot 8–10 months; illustrative only, not commitments. Validate scope with real delivery companies before expanding. Financial examples must not be treated as approved accounting rules; use exact monetary representation and traceable transactions.

## 9. Collaboration protocol — founder, ChatGPT, Codex, Claude Code

- Founder approves scope and architecture, performs manual acceptance, authorizes Git operations and deployment.
- ChatGPT plans tasks and reviews reported evidence; it does not automatically inspect the local repository.
- Codex and Claude Code may implement or review assigned tasks. Neither is automatically authorized to expand scope, change privileges or deploy.
- Before work, read AGENTS.md, this roadmap, PROGRESS.md, relevant architecture docs and current task report. If CLAUDE.md is added, have it point to these canonical files rather than duplicate the roadmap.
- Assign one writer per overlapping module/branch. Use separate branches/worktrees for independent tasks; coordinate shared database migrations and test infrastructure. Do not run conflicting database probes simultaneously.
- Start from verified Git state; preserve dirty work. Inspect actual migration history and environment before modifying anything. Never reset databases or rewrite migrations to resolve branch mismatch.
- Use design gate → explicit approval → implementation → automated acceptance → manual review → commit/push → CI → merge. No next task without approval.
- Keep checkpoints after each major step, including when context is compacted or usage limits interrupt execution. Do not rerun expensive work unnecessarily; verify evidence and resume.
- Reports must identify exact files, tests, counts, durations, migration checksums/state, blockers, assumptions, remaining risks and manual commands. Never claim tests passed without running them or obtaining clearly attributed evidence.

### Checkpoint template (copy into section 10 when updating)

```text
Date / assistant:
Task / branch / HEAD:
Status:
Approved scope:
Completed work and evidence:
Files changed:
Development/test migration state:
Tests (counts, suites, results):
Blockers / risks / decisions needed:
Exact next action:
Manual acceptance / CI / merge status:
```

## 10. Change log and handoff history

| Date       | Update                                               | Evidence / status                                                                                                           |
| ---------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-01 | Initial master roadmap created                       | Conversation-derived snapshot; 2.7 still in progress                                                                        |
| 2026-12-02 | Task 2.7 locally accepted; manual fixtures cleaned   | 496 tests/32 suites, 85 HTTP, 40 preflight and 35 real-browser assertions; CI correction validated; GitHub CI/merge pending |
| 2026-12-02 | Fresh database bootstrap correction verified         | 497 tests/32 suites, six checksums, restricted ownership and restart refusal verified. Hosted CI and merge pending.         |
| 2026-12-02 | Task 2.7 merged and onboarding architecture proposed | PR #6 merged at e81956b after three successful hosted jobs. Task 2.8.1 awaits approval.                                     |

Append future checkpoints here or link detailed reports. Keep historical accepted milestones intact and update the current dashboard and active handoff together.

## 11. Related repository documents

Consult `AGENTS.md`, `README.md`, `docs/development/PROGRESS.md`, `docs/architecture/OVERVIEW.md`, `DATABASE.md`, `API.md`, `REDIS.md`, `QUEUES.md`, `IDENTITY.md`, `PASSWORDS.md`, `SESSIONS.md`, `AUTHORIZATION.md`, `RLS.md` (architecture directory), and `docs/development/TASK-2.6-REPORT.md`, `TASK-2.6-VERIFICATION.json`, `TASK-2.7-REPORT.md`, `TASK-2.7-CREDENTIAL-PROBE.json`, `TASK-2.7-LOOKUP-EXCEPTION-DESIGN.md`. Verify paths and current contents locally. AUTHENTICATION.md and TASK-2.7-FINAL-AUTOMATED-REPORT.md contain the completed locally accepted contracts, browser evidence, cleanup and merge record. See [ONBOARDING.md](docs/architecture/ONBOARDING.md) for the Task 2.8 proposal.

**Source limitation:** This initial roadmap consolidates the conversation and reported Codex results, not a direct repository audit. Future phase details, Phase 6 numbering, collaboration rules and estimates are proposed planning choices. Reconcile with actual repository evidence before treating the snapshot as authoritative implementation state.
