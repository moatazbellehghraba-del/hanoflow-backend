import { createHash } from 'node:crypto';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { AUTH_LOOKUP_MANIFEST } from './auth-lookup-manifest.js';

type QueryClient = Pick<PrismaClient, '$queryRaw'>;
const normalize = (value: string): string =>
  value.replace(/\r\n/g, '\n').trim();

// pg_get_expr qualifies known dependencies according to the caller search_path.
// Normalize only these fixed schema qualifiers; never arbitrary object names.
const expression = (value: unknown): unknown =>
  typeof value === 'string'
    ? value
        .replace(/\bpublic\./g, '')
        .replace(/\bpg_catalog\./g, '')
        .replace(/\s+/g, ' ')
        .trim()
    : value;

export async function verifyAuthLookupContract(
  db: QueryClient,
): Promise<number> {
  const functions = await db.$queryRaw<
    Array<{
      oid: number;
      definition: string;
      safe: boolean;
    }>
  >`
    SELECT p.oid::integer oid,pg_get_functiondef(p.oid) definition,
      pg_get_userbyid(p.proowner)='hanoflow_migrator'
      AND p.prosecdef AND p.provolatile='s' AND p.proisstrict
      AND NOT p.proleakproof AND NOT p.proretset AND p.provariadic=0
      AND p.pronargdefaults=0 AND p.proargtypes::text='25'
      AND p.prorettype='uuid'::regtype AND p.prokind='f' AND l.lanname='sql'
      AND p.proconfig=ARRAY['search_path=pg_catalog, pg_temp']::text[]
      AND NOT r.rolsuper AND NOT r.rolbypassrls
      AND NOT r.rolcreatedb AND NOT r.rolcreaterole AND NOT r.rolreplication AND NOT r.rolinherit
      AND (SELECT count(*)=2 AND bool_and(
        a.grantee IN ('hanoflow_migrator'::regrole,'hanoflow_runtime'::regrole)
        AND a.grantor='hanoflow_migrator'::regrole
        AND a.privilege_type='EXECUTE' AND NOT a.is_grantable)
        FROM aclexplode(p.proacl) a)
      AND has_function_privilege('hanoflow_runtime',p.oid,'EXECUTE')
      AND NOT has_function_privilege('hanoflow_test_fixture',p.oid,'EXECUTE')
      AND NOT has_function_privilege('hanoflow_bootstrap',p.oid,'EXECUTE') AS safe
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    JOIN pg_language l ON l.oid=p.prolang JOIN pg_roles r ON r.oid=p.proowner
    WHERE n.nspname='hf_security' AND p.proname='find_login_user_id'`;
  const f = functions[0];
  if (
    functions.length !== 1 ||
    !f?.safe ||
    createHash('sha256').update(normalize(f.definition)).digest('hex') !==
      AUTH_LOOKUP_MANIFEST.functionDefinitionSha256
  )
    throw new Error('Unapproved authentication database contract');

  const acl = await db.$queryRaw<Array<{ safe: boolean }>>`
    SELECT NOT EXISTS (
      SELECT 1 FROM pg_class t CROSS JOIN LATERAL aclexplode(t.relacl) a
      WHERE t.oid='public."PasswordCredential"'::regclass AND
        (a.grantor<>'hanoflow_migrator'::regrole OR a.is_grantable OR NOT
          (a.grantee='hanoflow_migrator'::regrole OR
           (current_database()='hanoflow_test' AND a.grantee='hanoflow_test_fixture'::regrole))))
    AND NOT EXISTS (
      SELECT 1 FROM pg_attribute c CROSS JOIN LATERAL aclexplode(c.attacl) a
      WHERE c.attrelid='public."PasswordCredential"'::regclass AND
        (a.grantor<>'hanoflow_migrator'::regrole OR a.is_grantable OR
         (a.grantee<>'hanoflow_migrator'::regrole AND NOT
           (a.grantee='hanoflow_runtime'::regrole AND
             ((a.privilege_type='SELECT' AND c.attname IN ('userId','passwordHash','passwordChangedAt','updatedAt')) OR
              (a.privilege_type='UPDATE' AND c.attname='userId')))))) AS safe`;
  if (acl[0]?.safe !== true)
    throw new Error('Unapproved credential access ACL');
  const policies = await db.$queryRaw<
    Array<{
      tablename: string;
      policyname: string;
      permissive: string;
      roles: string;
      cmd: string;
      qual: string | null;
      with_check: string | null;
    }>
  >`
    SELECT q.tablename,q.policyname,q.permissive,q.roles::text,q.cmd,q.qual,q.with_check
    FROM pg_policies q JOIN pg_namespace n ON n.nspname=q.schemaname
    JOIN pg_class t ON t.relnamespace=n.oid AND t.relname=q.tablename
    JOIN pg_policy p ON p.polrelid=t.oid AND p.polname=q.policyname
    WHERE q.schemaname='public' AND q.tablename IN ('User','PasswordCredential')
      AND EXISTS (SELECT 1 FROM unnest(p.polroles) x WHERE CASE WHEN x=0 THEN true
        ELSE pg_has_role('hanoflow_runtime',x,'USAGE') OR pg_has_role('hanoflow_migrator',x,'USAGE') END)
    ORDER BY q.tablename,q.policyname`;
  const canonical = (rows: ReadonlyArray<Record<string, unknown>>) =>
    JSON.stringify(
      rows.map((row) =>
        Object.fromEntries(
          Object.entries(row).map(([key, value]) => [
            key,
            key === 'qual' || key === 'with_check' ? expression(value) : value,
          ]),
        ),
      ),
    );
  if (canonical(policies) !== canonical(AUTH_LOOKUP_MANIFEST.policies))
    throw new Error('Unapproved authentication database policies');
  const columns = await db.$queryRaw<
    Array<{
      table_name: string;
      column_name: string;
      privilege_type: string;
    }>
  >`SELECT table_name,column_name,privilege_type FROM information_schema.column_privileges
     WHERE table_schema='public' AND grantee='hanoflow_runtime'
     ORDER BY table_name,column_name,privilege_type`;
  if (JSON.stringify(columns) !== JSON.stringify(AUTH_LOOKUP_MANIFEST.columns))
    throw new Error('Unapproved runtime column privileges');
  for (const dependency of AUTH_LOOKUP_MANIFEST.dependencies) {
    const rows = await db.$queryRaw<
      Array<{ definition: string; safe: boolean }>
    >`
      SELECT pg_get_functiondef(p.oid) definition,
        NOT p.prosecdef AND pg_get_userbyid(p.proowner)='hanoflow_migrator'
        AND p.proconfig=ARRAY['search_path=pg_catalog, pg_temp']::text[]
        AND (SELECT count(*)=2 AND bool_and(a.grantee IN ('hanoflow_migrator'::regrole,'hanoflow_runtime'::regrole)
          AND a.grantor='hanoflow_migrator'::regrole AND a.privilege_type='EXECUTE' AND NOT a.is_grantable)
          FROM aclexplode(p.proacl) a)
        AND has_function_privilege('hanoflow_runtime',p.oid,'EXECUTE')
        AND NOT has_function_privilege('hanoflow_bootstrap',p.oid,'EXECUTE')
        AND NOT has_function_privilege('hanoflow_test_fixture',p.oid,'EXECUTE') AS safe
      FROM pg_proc p WHERE p.oid=to_regprocedure(${dependency.signature})`;
    const row = rows[0];
    if (
      rows.length !== 1 ||
      !row?.safe ||
      createHash('sha256').update(normalize(row.definition)).digest('hex') !==
        dependency.sha256
    )
      throw new Error('Unapproved authentication database dependency');
  }
  const triggers = await db.$queryRaw<Array<{ safe: boolean }>>`
    SELECT count(*)=1 AND bool_and(t.tgenabled='O' AND t.tgtype=19
      AND t.tgfoid='hf_security.immutable_credential_user_id()'::regprocedure
      AND t.tgattr::text=(SELECT attnum::text FROM pg_attribute
        WHERE attrelid='public."PasswordCredential"'::regclass AND attname='userId')
      AND t.tgqual IS NULL AND t.tgnargs=0) AS safe
    FROM pg_trigger t WHERE t.tgrelid='public."PasswordCredential"'::regclass
      AND NOT t.tgisinternal AND t.tgname='password_credential_immutable_user_id'`;
  if (triggers[0]?.safe !== true)
    throw new Error('Unapproved credential identifier protection');
  return f.oid;
}
