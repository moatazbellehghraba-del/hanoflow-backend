-- Approved single-function exception candidate, not a deployable migration.
-- Rollback-only security/performance acceptance must pass before finalization.
BEGIN;

CREATE FUNCTION hf_security.login_email() RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
 SELECT CASE WHEN octet_length(current_setting('app.login_email',true)) BETWEEN 1 AND 1016
 THEN CASE WHEN char_length(current_setting('app.login_email',true)) BETWEEN 1 AND 254
  AND current_setting('app.login_email',true) COLLATE "C" =
      lower(btrim(current_setting('app.login_email',true),E' \t\n\r\f\013') COLLATE "pg_unicode_fast") COLLATE "C"
 THEN current_setting('app.login_email',true) ELSE NULL END ELSE NULL END
$$;
REVOKE ALL ON FUNCTION hf_security.login_email() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hf_security.login_email() TO hanoflow_runtime;

ALTER POLICY user_runtime_select ON public."User" TO hanoflow_runtime USING (
 CASE WHEN current_setting('app.access_path',true)='auth_lookup'
 THEN "canonicalEmail"=hf_security.login_email()
 ELSE id=hf_security.context_uuid('app.user_id') OR EXISTS (
  SELECT 1 FROM public."Membership" m
  WHERE m."userId"="User".id AND m."tenantId"=hf_security.tenant()) END
);

CREATE POLICY user_auth_lookup_owner_select ON public."User"
 FOR SELECT TO hanoflow_migrator USING (
 current_setting('app.access_path',true)='auth_lookup'
 AND "canonicalEmail"=hf_security.login_email()
);

CREATE FUNCTION hf_security.find_login_user_id(p_canonical_email text)
RETURNS uuid LANGUAGE sql STABLE STRICT SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
 SELECT u.id
 FROM public."User" AS u
 WHERE current_setting('app.access_path',true)='auth_lookup'
   AND p_canonical_email COLLATE "C"=hf_security.login_email() COLLATE "C"
   AND u."canonicalEmail"=p_canonical_email COLLATE "C"
$$;
REVOKE ALL ON FUNCTION hf_security.find_login_user_id(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hf_security.find_login_user_id(text) TO hanoflow_runtime;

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
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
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
