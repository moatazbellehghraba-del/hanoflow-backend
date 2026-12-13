import type { PrismaClient } from '../../generated/prisma/client.js';

const triggerBody = `
BEGIN
    RAISE EXCEPTION 'Self-service creation receipt is immutable' USING ERRCODE = '23514';
END;
`;

export async function verifyCreationReceiptContract(
  db: Pick<PrismaClient, '$queryRaw'>,
): Promise<boolean> {
  const rows = await db.$queryRaw<Array<{ safe: boolean }>>`
    WITH receipt AS (
      SELECT t.*, current_database()='hanoflow_test' AS test_database,
        to_regrole('hanoflow_test_fixture')::oid AS fixture
      FROM pg_class t WHERE t.oid=to_regclass('public."SelfServiceCompanyCreation"')
    )
    SELECT t.relkind='r' AND t.relowner='hanoflow_migrator'::regrole
      AND t.relrowsecurity AND t.relforcerowsecurity
      AND NOT EXISTS (
        SELECT FROM pg_roles r
        WHERE r.rolname IN ('hanoflow_runtime','hanoflow_bootstrap')
          AND (has_table_privilege(r.oid,t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
            OR has_any_column_privilege(r.oid,t.oid,'SELECT,INSERT,UPDATE,REFERENCES')
            OR pg_has_role(r.oid,t.relowner,'SET')
            OR pg_has_role(r.oid,t.fixture,'SET'))
      )
      AND (SELECT count(*) FILTER (WHERE a.grantee<>t.relowner)
                   = CASE WHEN t.test_database THEN 1 ELSE 0 END
        AND coalesce(bool_and(a.grantee=t.relowner OR (t.test_database AND
          a.grantee=t.fixture AND a.grantor=t.relowner AND
          a.privilege_type='SELECT' AND NOT a.is_grantable)),true)
        FROM aclexplode(coalesce(t.relacl,acldefault('r',t.relowner))) a)
      AND (SELECT count(*) = CASE WHEN t.test_database THEN 3 ELSE 0 END
        AND coalesce(bool_and(t.test_database AND a.grantee=t.fixture
          AND a.grantor=t.relowner AND a.privilege_type='INSERT' AND NOT a.is_grantable
          AND c.attname IN ('tenantId','creatorUserId','attemptId')),true)
        FROM pg_attribute c CROSS JOIN LATERAL aclexplode(c.attacl) a
        WHERE c.attrelid=t.oid)
      AND (SELECT array_agg(c.attname::text || ':' || format_type(c.atttypid,c.atttypmod) ||
          ':' || coalesce(pg_get_expr(d.adbin,d.adrelid),'') ORDER BY c.attnum)
          = ARRAY['tenantId:uuid:','creatorUserId:uuid:','attemptId:uuid:',
                  'completedAt:timestamp(3) with time zone:statement_timestamp()']
        AND bool_and(c.attnotnull AND c.attidentity='' AND c.attgenerated='')
        FROM pg_attribute c LEFT JOIN pg_attrdef d ON (d.adrelid,d.adnum)=(c.attrelid,c.attnum)
        WHERE c.attrelid=t.oid AND c.attnum>0 AND NOT c.attisdropped)
      AND (SELECT count(*)=3 AND bool_and(c.convalidated AND NOT c.condeferrable
        AND CASE c.conname
          WHEN 'SelfServiceCompanyCreation_pkey' THEN c.contype='p' AND c.conkey=ARRAY[1]::smallint[]
          WHEN 'SelfServiceCompanyCreation_tenantId_fkey' THEN c.contype='f'
            AND c.conkey=ARRAY[1]::smallint[] AND c.confrelid='public."Tenant"'::regclass
            AND c.confkey=ARRAY[1]::smallint[] AND c.confdeltype='r' AND c.confupdtype='r'
          WHEN 'SelfServiceCompanyCreation_creatorUserId_fkey' THEN c.contype='f'
            AND c.conkey=ARRAY[2]::smallint[] AND c.confrelid='public."User"'::regclass
            AND c.confkey=ARRAY[1]::smallint[] AND c.confdeltype='r' AND c.confupdtype='r'
          ELSE false END)
        FROM pg_constraint c WHERE c.conrelid=t.oid AND c.contype<>'n')
      AND (SELECT count(*)=3 AND bool_and(m.amname='btree' AND i.indisvalid AND i.indisready
        AND i.indpred IS NULL AND i.indexprs IS NULL AND i.indnatts=i.indnkeyatts
        AND i.indoption::text IN ('0','0 0')
        AND CASE k.relname
          WHEN 'SelfServiceCompanyCreation_pkey' THEN i.indisprimary AND i.indisunique AND i.indkey::text='1'
          WHEN 'SelfServiceCompanyCreation_attemptId_key' THEN NOT i.indisprimary AND i.indisunique AND i.indkey::text='3'
          WHEN 'SelfServiceCompanyCreation_creatorUserId_tenantId_idx' THEN NOT i.indisunique AND i.indkey::text='2 1'
          ELSE false END)
        FROM pg_index i JOIN pg_class k ON k.oid=i.indexrelid
        JOIN pg_am m ON m.oid=k.relam WHERE i.indrelid=t.oid)
      AND (SELECT count(*)=CASE WHEN t.test_database THEN 2 ELSE 0 END
        AND coalesce(bool_and(t.test_database AND p.polroles=ARRAY[t.fixture]
          AND p.polpermissive AND CASE p.polname
            WHEN 'fixture_receipt_select' THEN p.polcmd='r' AND p.polwithcheck IS NULL
              AND pg_get_expr(p.polqual,p.polrelid) IS NOT DISTINCT FROM '(current_database() = ''hanoflow_test''::name)'
            WHEN 'fixture_receipt_insert' THEN p.polcmd='a' AND p.polqual IS NULL
              AND pg_get_expr(p.polwithcheck,p.polrelid) IS NOT DISTINCT FROM '(current_database() = ''hanoflow_test''::name)'
            ELSE false END),true)
        FROM pg_policy p WHERE p.polrelid=t.oid)
      AND (SELECT count(*)=1 AND bool_and(g.tgname='self_service_creation_receipt_immutable'
        AND g.tgenabled='O' AND g.tgtype=27 AND g.tgqual IS NULL
        AND g.tgnargs=0 AND g.tgattr::text=''
        AND f.oid=to_regprocedure('hf_security.reject_creation_receipt_change()')
        AND f.proowner=t.relowner AND NOT f.prosecdef AND f.prokind='f'
        AND l.lanname='plpgsql' AND f.prorettype='trigger'::regtype
        AND f.proconfig=ARRAY['search_path=pg_catalog, pg_temp']::text[]
        AND f.prosrc=${triggerBody}
        AND (SELECT count(*)=1 AND bool_and(a.grantee=t.relowner AND a.grantor=t.relowner
          AND a.privilege_type='EXECUTE' AND NOT a.is_grantable)
          FROM aclexplode(coalesce(f.proacl,acldefault('f',f.proowner))) a))
        FROM pg_trigger g JOIN pg_proc f ON f.oid=g.tgfoid JOIN pg_language l ON l.oid=f.prolang
        WHERE g.tgrelid=t.oid AND NOT g.tgisinternal) AS safe
    FROM receipt t`;
  return rows.length === 1 && rows[0]?.safe === true;
}
