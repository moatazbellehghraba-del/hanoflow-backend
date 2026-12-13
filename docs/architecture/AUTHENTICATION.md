# Authentication foundation — Task 2.7

Merged through PR #6 on 2026-12-02 after successful hosted CI. Final local baseline
is 497 tests in 32 suites. Earlier acceptance includes 85 supplemental HTTP, 40 preflight/security and
35 real-browser assertions, zero browser failures. Edge 158.0.4370.45 was driven
in a real isolated headless context by standalone playwright-core 1.65.2 outside
the repository. Actual cookie storage, HttpOnly/Lax/root/host-only attributes,
JavaScript isolation, local HTTP, rotation, expiry, CSRF, CORS and logout passed.
This does not verify production HTTPS/Secure-cookie enforcement. Manual Postman
fixtures and their manifest have been removed through guarded cleanup. See the
[final acceptance report](../development/TASK-2.7-FINAL-AUTOMATED-REPORT.md).

AuthModule is a non-global module. It composes Identity, Sessions, Authorization,
Audit and the existing restricted database adapter. APP_GUARD supplies default-deny
authentication for HTTP and GraphQL. The explicit public handler manifest contains
REST liveness/readiness and GraphQL health. Login and credential exchanges pass
transport/CSRF checks and authenticate at their transactional boundary. They are
not passed through the ordinary access guard, which would preempt refresh replay.
No registration, recovery, verification, onboarding, platform elevation or business
API is implemented. Future business handlers still need current resource/RBAC
checks, tenant preconditions and reviewed abuse policies; authentication alone is
not resource authorization.

## Credential lookup and proof

Migration `20261127220000_authentication_credential_access` introduces exactly one
approved SECURITY DEFINER capability: `hf_security.find_login_user_id(text)` returns
a UUID or null. Its owner is hanoflow_migrator; only that owner and runtime have
EXECUTE. Its SQL body is fixed, STABLE and STRICT, with search_path pg_catalog,
pg_temp, qualified dependencies, no dynamic SQL, mutation, role switch, LEAKPROOF or
bypass. The owner remains subject to ENABLE/FORCE RLS and one canonical-account
SELECT policy. The existing unique C-collated text_ops index supplies selective
canonicalEmail conditions. No runtime email/canonicalEmail column grant exists.

The invoker path grants runtime only PasswordCredential SELECT(userId,
passwordHash,passwordChangedAt,updatedAt) and lock-enabling UPDATE(userId), with
auth_lookup-only, email/ID-bound policies. A pinned invoker trigger prohibits ID
reassignment. Runtime cannot create/delete credentials or modify hashes/timestamps.
All twelve tables retain FORCE RLS. The verifier pins the function, dependencies,
ACLs, policies, column matrix and trigger, rejects unexpected executable definers,
and preserves role/schema/table prohibitions. Security-version drift fails closed.

These are delegated lookup capabilities, not database authentication. A runtime
connection able to set application settings can resolve a supplied canonical
email and use the scoped credential path. Arbitrary SQL/runtime compromise is
outside this threat model. FORCE RLS does not remove the migrator owner's DDL
authority. A selected UUID never proves password knowledge.

Login proceeds through distributed source/account/pair admission, PostgreSQL
Unicode canonicalization (the existing ASCII trim set and pg_unicode_fast lower),
restricted indexed selection and a short credential snapshot transaction. Actual
Argon2 verification runs outside transactions/locks, with a real dummy hash for
unknown/missing/unsupported credentials. The final transaction locks User FOR
UPDATE then PasswordCredential FOR SHARE, rechecks canonical binding, eligibility,
exact hash and both timestamps, clears lookup visibility, and establishes an
IDENTITY session and its audit in that same transaction. No nested independent
transaction or early credential delivery occurs. No rehash is persisted.

Argon2 remains 65536 KiB / 3 / 1 / 32 bytes, v19, with one active/two waiting and a
one-second queue deadline. Password inputs are bounded to 1024 UTF-8 bytes without
applying creation minimums to login. At most three admitted login operations retain
state/failure-delay timers. The initial 250 ms + 0–25 ms failure-delay target runs
after hashing/locks and observes cancellation. Actual work can exceed the target;
local measurements are not timing indistinguishability or production guarantees.

## Transport and configuration

Every auth/identity request declares X-HanoFlow-Client: browser or native.
Browser credentials use __Host-hf-access and __Host-hf-refresh: host-only, Path=/,
HttpOnly, Secure, SameSite=Lax, with issuance expiry. They never appear in browser
JSON. Native access uses exactly Authorization: Bearer hfa_… and refresh uses the
refreshToken body field; issuance returns both opaque credentials in native JSON.
Persisted BROWSER/MOBILE client kind must match. Tokens remain 32 random bytes,
canonical Base64URL with purpose prefixes; PostgreSQL stores SHA256 digests only.

Native requests reject every Cookie, Origin and Sec-Fetch-* presentation. Native
login and refresh also reject Authorization; omit bearer credentials on those
endpoints. Browser ambient access cookies do not preempt refresh processing.
Rejecting browser indicators prevents ordinary browser fetches from selecting
native JSON issuance, but does not
attest a genuine native app: curl can imitate a client. Reject duplicate raw auth
headers, duplicate credential cookies, mixed transports, wrong-purpose/noncanonical
tokens and URL credential parameters. Do not store browser tokens in web storage.
Native clients should keep access in memory and refresh in OS secure storage.

Validated settings: AUTH_PUBLIC_API_ORIGIN, AUTH_ALLOWED_BROWSER_ORIGINS (exact
comma-separated origins), AUTH_TRUSTED_PROXY_CIDRS (empty by default),
AUTH_RATE_HMAC_KEY (canonical Base64URL, at least 32 cryptographically random bytes),
AUTH_DEV_ALLOW_HTTP (false by default). Runtime files are ignored; never print keys
or import admin/migration/fixture settings into Nest. All participating instances
must share the HMAC key, namespace and thresholds. Rotation/cutover needs coordinated
operational review; changing a key changes counter identities.

The explicit local exception requires development, AUTH_DEV_ALLOW_HTTP=true,
actual loopback listening, the existing API port3000 and exact http://localhost:3000
and http://localhost:5173 origins. It uses hf_dev_access/hf_dev_refresh without
Secure. Production/test reject the flag. Native HTTP is allowed only under that
same exception. Production domains, TLS/proxy topology and cross-site deployment
remain unapproved. Never enable trust-all or proxy-hop-count assumptions.

Browser mutations, including login, exchanges, logout and DELETE, require exact
approved nonnull Origin, application/json with an object body ({} for bodyless
operations), and X-HanoFlow-CSRF: 1. GraphQL mutations use the same rule. CORS
permits only the exact origins and reviewed methods/headers with credentials;
X-Request-Id and Retry-After are exposed. CORS/SameSite alone are not CSRF controls.
Auth/protected identity and GraphQL responses are no-store, without ETags or
conditional 304s. Errors and logs exclude credentials, hashes, bodies and variables;
auth URL paths use fixed labels. Correlation IDs are server assigned.

## REST contracts

Base: /api/v1/auth. JSON DTOs reject unknown properties. UUID inputs use UUIDv4.
Issuance returns sessionId, accessExpiresAt, refreshExpiresAt; native additionally
receives accessToken and refreshToken. Browser receives credential cookies only.

| Method/path         | Body and authentication                                                      | Result                                                 |
| ------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------ |
| POST login          | {email,password}; explicit transport; browser CSRF                           | 200, identity-only issuance                            |
| POST refresh        | browser {}; native {refreshToken}; no access requirement                     | 200, atomic rotation                                   |
| POST logout         | browser {}; native {refreshToken?}, optional bearer                          | 204; revoke by valid proof or cleanup-only             |
| POST logout-all     | {}; current access                                                           | 204; revoke own sessions under User serialization      |
| GET me              | current access                                                               | safe current user/session/selected tenant              |
| GET memberships     | current access; optional cursor                                              | own eligible memberships, at most50, ID order          |
| POST select-tenant  | browser {tenantId}; native {tenantId,refreshToken}; both current credentials | 200, rotate and increment contextVersion               |
| GET sessions        | current access                                                               | first50 own active/eligible sessions, safe fields only |
| DELETE sessions/:id | {}; current access; browser CSRF                                             | 204 owned target, 404 unknown/foreign                  |

Selection requires X-HanoFlow-Expected-Tenant: identity or the current canonical
tenant UUID, and X-HanoFlow-Context-Version: current positive integer. A mismatch
returns409 without consuming an unconsumed refresh. An otherwise admitted consumed
refresh is processed first: revoke/audit commit, then401, even with stale expected
context. Malformed transport/CSRF/headers are rejected before this processing.
Ordinary failures are400/401/403/404, explicit abuse denial429 with Retry-After,
required-control/operational unavailability503. Login eligibility failures are
generic401. No endpoint accepts user IDs, role arrays or permission arrays as proof.

Logout accepts either valid current access or unconsumed current refresh proof.
If both are supplied, they must identify the same session/context; an expired
matching access credential does not cancel a valid refresh proof. Mixed session
or context credentials are rejected. Logout neither rotates nor extends idle.
No usable proof means204 cleanup-only; malformed/ambiguous requests are rejected.
Explicit successful browser logout clears matching cookie attributes. Failed401
exchanges never clear cookies, avoiding deletion of another tab's newer cookies.
Known consumed refresh is not standalone logout authority. Revocation is protective
and never grants tenant/business access. DELETE is effect-idempotent with another
valid caller session; revoking the caller itself invalidates later calls.

Only successful refresh extends persisted idle. Selection preserves idle, absolute
expiry and lastActivityAt while rotating/versioning. All new credential expiries
clip to persisted session limits. Browser policy remains10m/30m/12h; mobile remains
10m/7d/30d. Absolute expiry never extends. Use one cross-tab single-flight mechanism
for every credential mutation, not just refresh. A lost/ambiguous response must not
be blindly retried: coordinate cleanup and authenticate again. There is no grace.

GraphQL /graphql exposes protected me and myMemberships(cursor), reusing the same
proof and services. me includes user{id,status,emailVerified}, safe session fields
and optional selectedTenant{id,name,slug,membershipId,permissions}. Memberships
contain only own eligible membership/tenant identity. No email/hash/digest or
credential output exists. Nested resolvers use guards. Mixed health/me queries do
not make me public. Execution errors use UNAUTHENTICATED, FORBIDDEN, RATE_LIMITED,
CONTEXT_MISMATCH, SERVICE_UNAVAILABLE or the existing sanitized input/error codes.
Existing token/body/depth/field limits, batching/APQ prohibitions and production
introspection restrictions remain.

## Distributed admission and reliability

One separately owned lazy Redis connection uses two-second connect/one-second
commands, zero command retries, no offline buffering/replay and bounded reconnect
backoff. It is never the readiness or queue connection. EVAL is sent once: no SHA
cache/NOSCRIPT fallback is needed and ambiguous command failures are not replayed.
Redis TIME fixes windows; PXAT expiration aligns counters with reservations.
The atomic Lua budget includes one tracker and at most9999 counters, cleans at most
100 expired tracker members per command, and fails closed on capacity/error.
Lua partial writes are not rolled back; bookkeeping is conservative and bounded.

| Scope                                   | Fixed-window limit |
| --------------------------------------- | ------------------ |
| Login source                            | 30/5m and300/hour  |
| Login account / source-account pair     | 10/15m / 5/15m     |
| Refresh source / session                | 60/min / 10/min    |
| Selection source / session              | 30/min / 6/min     |
| Authenticated reads source / session    | 120/min / 60/min   |
| Protective revocations source / session | 30/min / 10/min    |

Keys are <QUEUE_PREFIX>:auth:v1:{auth}:<scope>:<domain-separated HMAC>. No raw email,
IP, credential or token digest is a key. Normalize IPv4-mapped IPv6 and canonical
IPv6; use full IPv6 addresses, without /64 aggregation. Shared NATs and rotating
IPv6 addresses have limits; these initial controls are not edge DDoS protection.
Session admission identities come from restricted PostgreSQL token selection, never
client session IDs. Redis waits occur outside DB transactions/locks.

Login/refresh/selection fail503 before credential mutation if required controls are
unavailable. Valid PostgreSQL-authenticated reads/protective revocations may proceed
during infrastructure failures. Explicit429 is never treated as an outage. Liveness
and GraphQL health stay dependency free; readiness requires PostgreSQL and Redis.
Successful login/rotation/replay/revocation/selection use existing atomic audits,
without duplicate login events or an unbounded failed-attempt database audit stream.

## Temporary manual acceptance

Run only after approved test migration and build, with the existing marked Redis
6381 and guarded hanoflow_test. Do not run test jobs against development Redis.

```powershell
$env:PATH='C:\dev-tools\node24;'+$env:PATH
npm run build
node scripts/auth-fixture.mjs create
# Enter a temporary password at the hidden prompt; never put it in arguments.
node scripts/auth-test-server.mjs
```

The fixture tool creates two synthetic test users/tenants, stores only owned IDs
and identifiers in ignored .env.auth-fixture-manifest.json, and hashes outside its
atomic fixture transaction. It refuses existing manifests and unrelated targets.
The server reads only restricted runtime configuration and marked Redis, verifies
actual runtime/database identity, and binds127.0.0.1:3000. It never reads fixture
credentials. Stop this owned server with Ctrl+C before cleanup:

```powershell
node scripts/auth-fixture.mjs cleanup
```

Cleanup verifies ownership markers, deletes only manifest-owned test records and
its exact Redis prefix, and removes the manifest only after success. A failed or
interrupted creation retains its ownership intent; cleanup is safe to resume.
Unexpected rows/FKs/markers cause refusal, not a broader delete or database reset.

Postman: use http://localhost:3000, Content-Type: application/json and explicit
X-HanoFlow-Client. Native login body is {"email":"<fixture email>","password":"<typed
temporary password>"}. Use returned access as Bearer for GET me/memberships/sessions.
Refresh body is {"refreshToken":"<current refresh>"}, without bearer. Selection body
is {"tenantId":"<own fixture tenant>","refreshToken":"<current refresh>"}, with bearer
and expected identity/1 headers initially; replace both tokens after success.
Repeat the consumed refresh to observe401 and durable family revocation. Log in
again before other tests. Logout accepts current bearer and/or matching body refresh;
logout-all and DELETE require {}. Another account's session target must return404.
Wrong password/unverified/suspended cases return generic401; CSRF/transport failures
must not consume refresh. Do not export token/password-bearing Postman collections,
console traces or environment files into Git.

For natural expiry, leave a fresh session unrefreshed for more than ten minutes:
GET me must return401, while current refresh before idle expiry can rotate. After
browser idle exceeds thirty minutes without refresh, refresh must also fail401.
Reads never extend idle. Automated acceptance separately changes only run-owned
fixture timestamps to verify near-idle/absolute boundaries and expired access;
there is no shortened application lifetime or production expiry override.

Browser mode in Postman: X-HanoFlow-Client: browser, Origin:
http://localhost:5173, X-HanoFlow-CSRF: 1, JSON bodies, cookie jar enabled, no bearer
or refreshToken field. Login returns no JSON credentials. Refresh/logout use {};
selection uses {tenantId}, current cookies and expected headers. Postman can verify
server headers/contracts, but cannot establish browser CORS/SameSite enforcement.

For real-browser acceptance, serve a blank development page only at the approved
localhost:5173 origin (using an existing frontend or a temporary local static
server). Use DevTools fetch with credentials:'include', JSON, browser/CSRF headers
and the fixture email. Type the temporary password into a password input and read
its value in the request; do not embed it in console history. Clear the input after
submission. Verify HttpOnly host-only Lax development cookies in browser storage,
no token in document.cookie/JSON/web storage, exact CORS preflight, no-store/no ETag,
and rejection of missing CSRF/unapproved origins. A browser fetch selecting native
must fail even with credentials:'omit'. Coordinate two tabs with Web Locks or a
single-flight mechanism for all credential mutations; explicitly verify stale
context409 and consumed replay401 without cookie clearing. Local HTTP does not
prove production Secure/TLS behavior. Production cookie formatting has offline
tests; real production browser/TLS acceptance awaits approved hosting topology.

## Verification, rollout and limits

Commands: npm test; npm run test:db; npm run test:redis; npm run test:auth;
node scripts/database-negative-check.mjs; and, after build,
node scripts/auth-indexed-credential-probe.mjs --applied-regression. The latter
uses the accepted six-migration test snapshot and rollback-owned representative
fixtures, retains internal plans, and independently verifies restoration. It never
reapplies the migration or changes development. The original pre-migration proof
and failed hidden-column evidence are preserved separately.

Apply migration six to test first. Keep application/security-version mismatch
fail-closed; do not weaken the verifier to run new code against five migrations.
After the entire acceptance gate passes, reverify development identity, original
checksums/records and apply the exact accepted SQL using the migrator CLI. Verify
both databases and compiled smoke tests. Never rewrite applied migrations, reset,
db push, delete volumes or use a privileged runtime fallback. Recovery should be a
reviewed forward migration or coordinated deployment; do not casually remove the
function/grants while the new runtime expects them. Preserve the administration
recovery account and original role/database isolation.

Production remains blocked by the existing documented dependency/deployment gates,
unapproved production domains/proxies, required client coordination and future
operational review. This task provides no compromised-password screening,
registration/recovery/MFA, retention jobs, business-resource policies or Task2.8.
See TASK-2.7-REPORT.md for actual measured results and verification boundaries.
