-- BLOCKED REVIEW DRAFT: not a deployable migration. The approved hidden-column
-- lookup filters correctly but scans all User rows in the measured query plans.
-- Retained outside prisma/migrations to prevent accidental application.
-- Keeps the five existing migrations, roles, models and FORCE RLS unchanged.
BEGIN;

CREATE FUNCTION hf_security.login_email() RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
 SELECT CASE
  WHEN char_length(current_setting('app.login_email',true)) BETWEEN 1 AND 254
   AND octet_length(current_setting('app.login_email',true)) <= 1016
   AND current_setting('app.login_email',true) COLLATE "C" =
       lower(btrim(current_setting('app.login_email',true),E' \t\n\r\f\013') COLLATE "pg_unicode_fast") COLLATE "C"
  THEN current_setting('app.login_email',true) ELSE NULL END
$$;
REVOKE ALL ON FUNCTION hf_security.login_email() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hf_security.login_email() TO hanoflow_runtime;

-- Exclusive lookup branch: existing self/tenant contexts cannot add other users
-- to an authentication lookup. No email/canonicalEmail SELECT grant is added.
ALTER POLICY user_runtime_select ON public."User" TO hanoflow_runtime USING (
 CASE WHEN current_setting('app.access_path',true)='auth_lookup'
 THEN "canonicalEmail"=hf_security.login_email()
 ELSE id=hf_security.context_uuid('app.user_id') OR EXISTS (
  SELECT 1 FROM public."Membership" m
  WHERE m."userId"="User".id AND m."tenantId"=hf_security.tenant()) END
);

-- Acyclic: PasswordCredential -> User -> Membership -> settings.
CREATE POLICY password_credential_auth_select ON public."PasswordCredential"
 FOR SELECT TO hanoflow_runtime USING (
 current_setting('app.access_path',true)='auth_lookup'
 AND "userId"=hf_security.context_uuid('app.login_user_id')
 AND EXISTS (SELECT 1 FROM public."User" u WHERE u.id="PasswordCredential"."userId")
);
CREATE POLICY password_credential_auth_lock ON public."PasswordCredential"
 FOR UPDATE TO hanoflow_runtime USING (
 current_setting('app.access_path',true)='auth_lookup'
 AND "userId"=hf_security.context_uuid('app.login_user_id')
 AND EXISTS (SELECT 1 FROM public."User" u WHERE u.id="PasswordCredential"."userId")
) WITH CHECK (
 current_setting('app.access_path',true)='auth_lookup'
 AND "userId"=hf_security.context_uuid('app.login_user_id')
 AND EXISTS (SELECT 1 FROM public."User" u WHERE u.id="PasswordCredential"."userId")
);

CREATE FUNCTION hf_security.immutable_credential_user_id() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
BEGIN
 IF NEW."userId" IS DISTINCT FROM OLD."userId" THEN
  RAISE EXCEPTION 'Credential identifier is immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION hf_security.immutable_credential_user_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hf_security.immutable_credential_user_id() TO hanoflow_runtime;
CREATE TRIGGER password_credential_immutable_user_id
 BEFORE UPDATE OF "userId" ON public."PasswordCredential"
 FOR EACH ROW EXECUTE FUNCTION hf_security.immutable_credential_user_id();

GRANT SELECT ("userId","passwordHash","passwordChangedAt","updatedAt"),
 UPDATE ("userId") ON public."PasswordCredential" TO hanoflow_runtime;
COMMIT;
