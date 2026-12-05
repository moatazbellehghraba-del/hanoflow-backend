import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { parse } from 'dotenv';
import pg from 'pg';
import {
  verifyRuntimeIdentity,
  DatabaseSecurityConfigurationError,
} from '../dist/infrastructure/database/runtime-identity.js';

// Deliberate isolated fault injection. Grants and SET SESSION AUTHORIZATION stay
// in one uncommitted test-only admin transaction and are always rolled back.
// No other connection ever acquires the injected privilege.
const admin = parse(readFileSync('.env'));
const u = new URL(admin.TEST_DATABASE_URL);
if (
  u.hostname !== '127.0.0.1' ||
  u.port !== '5434' ||
  u.pathname !== '/hanoflow_test' ||
  u.username !== 'hanoflow'
)
  throw new Error('Unsafe negative-check target');
const c = new pg.Client({
  connectionString: u.toString(),
  connectionTimeoutMillis: 2000,
  statement_timeout: 2000,
});
let checked = 0;
try {
  await c.connect();
  if (
    (
      await c.query(
        "SELECT current_database()='hanoflow_test' AND current_user='hanoflow' ok",
      )
    ).rows[0].ok !== true
  )
    throw new Error('Unsafe actual target');
  const adapter = {
    $queryRaw: async (strings, ...args) => {
      const sql = strings.reduce(
        (text, fragment, index) => text + (index ? '$' + index : '') + fragment,
        '',
      );
      return (await c.query(sql, args)).rows;
    },
  };
  async function positive() {
    await c.query('BEGIN');
    try {
      await c.query('SET SESSION AUTHORIZATION hanoflow_runtime');
      await verifyRuntimeIdentity(adapter);
    } finally {
      await c.query('ROLLBACK');
    }
  }
  await positive();
  for (const grant of [
    'GRANT INSERT ON public."Permission" TO hanoflow_runtime',
    'GRANT UPDATE(status) ON public."User" TO hanoflow_runtime',
    'GRANT SELECT ON public."AuditEvent" TO hanoflow_runtime',
    'GRANT SELECT(id) ON public."AuditEvent" TO hanoflow_runtime',
    'GRANT SELECT("createdAt") ON public."User" TO hanoflow_runtime',
    'GRANT INSERT(code) ON public."Permission" TO hanoflow_runtime',
    'GRANT SELECT("passwordHash") ON public."PasswordCredential" TO PUBLIC',
    'GRANT SELECT("passwordHash") ON public."PasswordCredential" TO hanoflow_bootstrap',
    'GRANT UPDATE("passwordChangedAt") ON public."PasswordCredential" TO hanoflow_runtime',
    'ALTER FUNCTION hf_security.find_login_user_id(text) OWNER TO hanoflow',
    'ALTER FUNCTION hf_security.find_login_user_id(text) SET search_path=public',
    'GRANT EXECUTE ON FUNCTION hf_security.find_login_user_id(text) TO PUBLIC',
    'GRANT EXECUTE ON FUNCTION hf_security.find_login_user_id(text) TO hanoflow_test_fixture',
    "CREATE OR REPLACE FUNCTION hf_security.find_login_user_id(p_canonical_email text) RETURNS uuid LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS 'SELECT NULL::uuid'",
    'ALTER FUNCTION hf_security.login_email() SECURITY DEFINER',
    'GRANT EXECUTE ON FUNCTION hf_security.login_email() TO PUBLIC',
    'ALTER FUNCTION hf_security.immutable_credential_user_id() SET search_path=public',
    'ALTER POLICY user_auth_lookup_owner_select ON public."User" USING (true)',
    'ALTER POLICY user_runtime_select ON public."User" USING (true)',
    'ALTER TABLE public."PasswordCredential" DISABLE TRIGGER password_credential_immutable_user_id',
    'GRANT SELECT ON public."TenantInvitation" TO hanoflow_runtime',
    'GRANT SELECT ("tokenDigest") ON public."TenantInvitation" TO PUBLIC',
    'GRANT DELETE ON public."TenantInvitation" TO hanoflow_test_fixture',
    'CREATE POLICY unexpected_invitation ON public."TenantInvitation" FOR SELECT TO hanoflow_runtime USING (true)',
    'ALTER POLICY fixture_test_only ON public."TenantInvitation" USING (true)',
    'ALTER TABLE public."TenantInvitation" DISABLE TRIGGER tenant_invitation_lifecycle',
    'GRANT INSERT (name) ON public."Tenant" TO hanoflow_runtime',
    'GRANT UPDATE (status, "updatedAt") ON public."Tenant" TO hanoflow_runtime',
    'GRANT INSERT ("userId") ON public."Membership" TO hanoflow_runtime',
    'GRANT INSERT (code) ON public."Role" TO hanoflow_runtime',
    'GRANT INSERT ("permissionCode") ON public."RolePermission" TO hanoflow_runtime',
    'ALTER FUNCTION hf_security.lookup_digest() SECURITY DEFINER',
    'GRANT SELECT ON public."SelfServiceCompanyCreation" TO hanoflow_runtime',
    'GRANT INSERT ("attemptId") ON public."SelfServiceCompanyCreation" TO PUBLIC',
    'GRANT TRUNCATE ON public."SelfServiceCompanyCreation" TO hanoflow_bootstrap',
    'GRANT INSERT ("completedAt") ON public."SelfServiceCompanyCreation" TO hanoflow_test_fixture',
    'ALTER TABLE public."SelfServiceCompanyCreation" NO FORCE ROW LEVEL SECURITY',
    'ALTER POLICY fixture_receipt_select ON public."SelfServiceCompanyCreation" USING (true)',
    'ALTER TABLE public."SelfServiceCompanyCreation" ENABLE ALWAYS TRIGGER self_service_creation_receipt_immutable',
    'GRANT EXECUTE ON FUNCTION hf_security.reject_creation_receipt_change() TO PUBLIC',
    'ALTER FUNCTION hf_security.reject_creation_receipt_change() SET search_path=public',
    'ALTER TABLE public."SelfServiceCompanyCreation" DROP CONSTRAINT "SelfServiceCompanyCreation_creatorUserId_fkey"',
    'DROP INDEX public."SelfServiceCompanyCreation_creatorUserId_tenantId_idx"',
    'ALTER TABLE public."SelfServiceCompanyCreation" ALTER COLUMN "completedAt" SET DEFAULT now()',
  ]) {
    await c.query('BEGIN');
    try {
      await c.query(grant);
      await c.query('SET SESSION AUTHORIZATION hanoflow_runtime');
      let denied = false;
      try {
        await verifyRuntimeIdentity(adapter);
      } catch (e) {
        if (!(e instanceof DatabaseSecurityConfigurationError)) throw e;
        denied = true;
      }
      if (!denied) throw new Error('Unsafe actual runtime privileges accepted');
      checked++;
    } finally {
      await c.query('ROLLBACK');
    }
    await positive();
  }
  let provisioningDenied = 0;
  let receiptAccessDenied = 0;
  for (const role of ['hanoflow_runtime', 'hanoflow_bootstrap']) {
    for (const [statement, receipt] of [
      `INSERT INTO public."Tenant" (name,slug,status) VALUES ('Denied','denied-provisioning-probe','PENDING')`,
      `UPDATE public."Tenant" SET status='ACTIVE',"updatedAt"=clock_timestamp() WHERE false`,
      `INSERT INTO public."Membership" ("tenantId","userId") VALUES (gen_random_uuid(),gen_random_uuid())`,
    ]
      .map((statement) => [statement, false])
      .concat([
        ['SELECT * FROM public."SelfServiceCompanyCreation"', true],
        [
          'INSERT INTO public."SelfServiceCompanyCreation" ("tenantId","creatorUserId","attemptId") VALUES (gen_random_uuid(),gen_random_uuid(),gen_random_uuid())',
          true,
        ],
        [
          'UPDATE public."SelfServiceCompanyCreation" SET "attemptId"=gen_random_uuid() WHERE false',
          true,
        ],
        ['DELETE FROM public."SelfServiceCompanyCreation" WHERE false', true],
        ['TRUNCATE public."SelfServiceCompanyCreation"', true],
      ])) {
      await c.query('BEGIN');
      try {
        await c.query(`SET SESSION AUTHORIZATION ${role}`);
        await c.query(`SELECT set_config('app.access_path','tenant',true),
          set_config('app.bootstrap_tenant_id','00000000-0000-0000-0000-000000000000',true),
          set_config('app.tenant_id','00000000-0000-0000-0000-000000000000',true),
          set_config('app.membership_id','00000000-0000-0000-0000-000000000000',true)`);
        try {
          await c.query(statement);
          throw new Error('Forged context obtained provisioning access');
        } catch (error) {
          if (error.code !== '42501') throw error;
          if (receipt) receiptAccessDenied++;
          else provisioningDenied++;
        }
      } finally {
        await c.query('ROLLBACK');
      }
    }
  }
  let receiptTriggerRejected = 0;
  // The superuser can reach the row without ACL or policy changes. The row
  // trigger must still fire, and the entire disposable fixture rolls back.
  await c.query('BEGIN');
  try {
    const tenantId = randomUUID();
    const userId = randomUUID();
    await c.query(
      'INSERT INTO public."Tenant" (id,name,slug,"updatedAt") VALUES ($1::uuid,$2,$1::uuid::text,now())',
      [tenantId, 'Receipt trigger probe'],
    );
    const email = userId + '@example.test';
    await c.query(
      'INSERT INTO public."User" (id,email,"canonicalEmail","updatedAt") VALUES ($1,$2,$2,now())',
      [userId, email],
    );
    await c.query(
      'INSERT INTO public."SelfServiceCompanyCreation" ("tenantId","creatorUserId","attemptId") VALUES ($1,$2,$3)',
      [tenantId, userId, randomUUID()],
    );
    for (const statement of [
      'UPDATE public."SelfServiceCompanyCreation" SET "attemptId"=gen_random_uuid() WHERE "tenantId"=$1',
      'DELETE FROM public."SelfServiceCompanyCreation" WHERE "tenantId"=$1',
    ]) {
      await c.query('SAVEPOINT receipt_trigger_probe');
      try {
        await c.query(statement, [tenantId]);
        throw new Error('Receipt trigger allowed a mutation');
      } catch (error) {
        if (
          error.code !== '23514' ||
          error.message !== 'Self-service creation receipt is immutable'
        )
          throw error;
        receiptTriggerRejected++;
      } finally {
        await c.query('ROLLBACK TO SAVEPOINT receipt_trigger_probe');
        await c.query('RELEASE SAVEPOINT receipt_trigger_probe');
      }
    }
  } finally {
    await c.query('ROLLBACK');
  }
  let ownerRejected = false;
  try {
    await verifyRuntimeIdentity(adapter);
  } catch (e) {
    if (!(e instanceof DatabaseSecurityConfigurationError)) throw e;
    ownerRejected = true;
  }
  if (!ownerRejected) throw new Error('Owner/superuser accepted');
  console.log(
    JSON.stringify({
      event: 'actual_runtime_privilege_faults_rejected',
      transactionalCases: checked,
      provisioningDenied,
      receiptAccessDenied,
      receiptTriggerRejected,
      ownerRejected,
    }),
  );
} catch (e) {
  console.error(
    JSON.stringify({
      event: 'negative_identity_check_failed',
      code: typeof e.code === 'string' ? e.code : 'SAFEGUARD',
    }),
  );
  process.exitCode = 1;
} finally {
  await c.end();
}
