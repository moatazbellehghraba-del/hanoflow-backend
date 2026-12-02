# Indexed authentication lookup — proposed narrow exception

Status: NOT approved, NOT implemented, NOT a migration. This document makes the
needed exception reviewable after the hidden-column query-plan acceptance failure.

## Proposed boundary

Retain all five database roles, all User email-column restrictions, FORCE RLS and
the one restricted application pool. Permit one fixed SQL SECURITY DEFINER function
to use the existing canonical-email unique index and return only User.id. It does
not verify passwords, mint identity proof, create sessions or return password hashes.

The existing migration/object-owner role owns the function. That role has broader
DDL authority than the function body needs; this is an explicit delegation tradeoff
requiring approval, not a claim of an unprivileged owner. Runtime cannot SET ROLE to
it, alter the function, create/shadow objects or disable RLS. A dedicated new owner
role is not proposed because no additional role is approved.

## Review SQL (not executed)

These statements would be part of the reviewed sixth migration after approval,
alongside the already approved invoker credential policies and immutable-ID trigger.
The login_email helper validates the bounded canonical transaction-local value.

```sql
CREATE POLICY user_auth_lookup_owner_select ON public."User"
  FOR SELECT TO hanoflow_migrator
  USING (
    current_setting('app.access_path', true) = 'auth_lookup'
    AND "canonicalEmail" = hf_security.login_email()
  );

CREATE FUNCTION hf_security.find_login_user_id(p_canonical_email text)
RETURNS uuid
LANGUAGE sql STABLE STRICT SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT u.id
  FROM public."User" AS u
  WHERE current_setting('app.access_path', true) = 'auth_lookup'
    AND p_canonical_email COLLATE "C" = hf_security.login_email() COLLATE "C"
    AND u."canonicalEmail" = p_canonical_email COLLATE "C"
$$;

-- Created by hanoflow_migrator, so ownership is already correct.
REVOKE ALL ON FUNCTION hf_security.find_login_user_id(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hf_security.find_login_user_id(text)
  TO hanoflow_runtime;
```

Canonical-email uniqueness bounds the scalar result to zero/one row. The explicit
column equality is evaluated under the function owner, whose table privileges
permit the indexed predicate; FORCE RLS still applies through the narrow owner
policy. The runtime receives neither canonicalEmail SELECT nor owner membership.

The function has no dynamic SQL, caller-selected schema/table/function, role switch,
credential output, mutation or caller-controlled search_path. All relation/helper
references are qualified; operators and collations resolve in pg_catalog. There is
no LEAKPROOF, BYPASSRLS or disabled FORCE RLS. PUBLIC receives no execution grant.

Custom settings remain trusted application inputs, not database authentication.
The function is a private account selector, never an externally exposed endpoint.
Arbitrary SQL compromise of runtime remains outside the accepted threat model.

## Required acceptance before deployment

- Test-first actual restricted-runtime calls, generated Prisma SQL and prepared
  plan reuse. Matching and missing lookups must use a bounded canonical-email
  index condition on representative owned data; no acceptance based on timing alone.
- Verify missing/invalid/conflicting contexts, Unicode canonicalization, wrong
  arguments and ordinary session/tenant credential invisibility.
- Assert exact function signature, owner, body, SECURITY DEFINER flag, safe
  search_path, target ACL and narrow owner policy from PostgreSQL catalogs.
- Keep runtime-verifier rejection of every other executable definer function and
  every unapproved table/column/role privilege. Never drop the general safeguard.
- Verify the returned ID is not authentication proof and cannot skip Argon2 or the
  locked snapshot/eligibility revalidation before session establishment.
- Preserve all baseline tests, identifier triggers, five historical migrations,
  bootstrap/fixture isolation and resource limits.

If this exception is approved, first test it in rollback-only isolation. Stop again
if its plans or security properties fail; do not silently add roles or grants.
