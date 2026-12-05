import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { parse } from 'dotenv';
import pg from 'pg';
import { PrismaClient, Prisma } from '../dist/generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';
import { verifyRuntimeIdentity } from '../dist/infrastructure/database/runtime-identity.js';
import { verifyAuthLookupContract } from '../dist/infrastructure/database/auth-lookup-contract.js';

const candidatePath =
  'docs/development/TASK-2.7-INDEXED-CREDENTIAL-CANDIDATE.sql';
const applied = process.argv.includes('--applied-regression');
if (process.argv.slice(2).some((value) => value !== '--applied-regression'))
  throw new Error('Unexpected probe argument');
const outputPath = applied
  ? 'docs/development/TASK-2.7-APPLIED-LOOKUP-REGRESSION.json'
  : 'docs/development/TASK-2.7-INDEXED-CREDENTIAL-PROBE.json';
const baseline = JSON.parse(
  readFileSync(
    applied
      ? 'docs/development/TASK-2.7-RESUME-PREFLIGHT.json'
      : 'docs/development/TASK-2.6-VERIFICATION.json',
  ),
).databases.find((d) => d.database === 'hanoflow_test');
const admin = parse(readFileSync('.env'));
const url = new URL(admin.TEST_DATABASE_URL);
if (
  url.hostname !== '127.0.0.1' ||
  url.port !== '5434' ||
  url.pathname !== '/hanoflow_test' ||
  url.username !== 'hanoflow'
)
  throw new Error('Unsafe indexed probe target');
const c = new pg.Client({
  connectionString: url.toString(),
  connectionTimeoutMillis: 2000,
  statement_timeout: 2000,
  query_timeout: 3000,
});
const report = {
  status: 'pending',
  date: new Date().toISOString(),
  fixtureRows: 20000,
  cases: [],
  checks: {},
  negativeContracts: [],
};
const captureId = randomUUID();
const captures = {};
const runtimeConfig = parse(readFileSync('.env.test-runtime'));
const runtimeUrl = new URL(runtimeConfig.TEST_DATABASE_URL);
assert(
  runtimeUrl.hostname === '127.0.0.1' &&
    runtimeUrl.port === '5434' &&
    runtimeUrl.pathname === '/hanoflow_test' &&
    runtimeUrl.username === 'hanoflow_runtime',
  'Runtime test target',
);
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: runtimeUrl.toString(),
    max: 1,
    connectionTimeoutMillis: 2000,
    statement_timeout: 2000,
    query_timeout: 3000,
  }),
  log: [{ level: 'query', emit: 'event' }],
});
prisma.$on('query', (e) => {
  if (e.query.includes('"PasswordCredential"'))
    captures.credential = { text: e.query, values: JSON.parse(e.params) };
  else if (e.query.includes('"User"'))
    captures.user = { text: e.query, values: JSON.parse(e.params) };
});
try {
  if (applied) await verifyRuntimeIdentity(prisma);
  const who =
    await prisma.$queryRaw`SELECT current_user role,session_user login,pg_backend_pid() pid`;
  assert(
    who[0]?.role === 'hanoflow_runtime' && who[0]?.login === 'hanoflow_runtime',
    'Prisma caller identity',
  );
  await prisma.user.findUnique({
    where: { id: captureId },
    select: { id: true, status: true, emailVerifiedAt: true },
  });
  try {
    await prisma.passwordCredential.findUnique({
      where: { userId: captureId },
      select: {
        userId: true,
        passwordHash: true,
        passwordChangedAt: true,
        updatedAt: true,
      },
    });
  } catch {}
  // Before the sixth migration, runtime correctly lacks all credential SELECT
  // grants, and Prisma emits no query event for that rejected operation. Capture
  // the same ORM-generated shape with the existing isolated fixture capability;
  // execute/assert that captured SQL later under actual runtime authority only.
  if (!captures.credential) {
    const raw = parse(
      readFileSync('.env.test-fixture'),
    ).TEST_DATABASE_FIXTURE_URL;
    const u = new URL(raw);
    assert(
      u.hostname === '127.0.0.1' &&
        u.port === '5434' &&
        u.pathname === '/hanoflow_test' &&
        u.username === 'hanoflow_test_fixture',
      'Fixture query capture target',
    );
    const fixture = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: raw,
        max: 1,
        connectionTimeoutMillis: 2000,
        statement_timeout: 2000,
        query_timeout: 3000,
      }),
      log: [{ level: 'query', emit: 'event' }],
    });
    fixture.$on('query', (e) => {
      if (e.query.includes('"PasswordCredential"'))
        captures.credential = { text: e.query, values: JSON.parse(e.params) };
    });
    try {
      const who =
        await fixture.$queryRaw`SELECT current_database() db,current_user role,session_user login`;
      assert(
        who[0]?.db === 'hanoflow_test' &&
          who[0]?.role === 'hanoflow_test_fixture' &&
          who[0]?.login === 'hanoflow_test_fixture',
        'Fixture query capture identity',
      );
      await fixture.passwordCredential.findUnique({
        where: { userId: captureId },
        select: {
          userId: true,
          passwordHash: true,
          passwordChangedAt: true,
          updatedAt: true,
        },
      });
      report.credentialSqlCapturedThroughIsolatedFixture = true;
    } finally {
      await fixture.$disconnect();
    }
  }
  assert(captures.user && captures.credential, 'Actual Prisma query capture');
  // pool.query may discard the connection used for the intentionally forbidden
  // pre-migration read. Establish the reuse baseline after that negative query.
  const pid = (await prisma.$queryRaw`SELECT pg_backend_pid() pid`)[0].pid;
  for (const end of ['commit', 'rollback', 'exception', 'timeout']) {
    let failed = false;
    try {
      await prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT set_config('app.access_path','auth_lookup',true),set_config('app.login_email','probe@example.test',true),set_config('app.login_user_id',${captureId},true)`;
          if (end === 'rollback' || end === 'exception')
            throw new Error('Owned probe rollback');
          if (end === 'timeout') await tx.$queryRaw`SELECT pg_sleep(0.25)`;
        },
        { maxWait: 1000, timeout: end === 'timeout' ? 100 : 5000 },
      );
    } catch {
      failed = true;
    }
    assert(
      failed === (end !== 'commit'),
      'Expected context transaction outcome',
    );
    const next =
      await prisma.$queryRaw`SELECT pg_backend_pid() pid,nullif(current_setting('app.access_path',true),'') mode,nullif(current_setting('app.login_email',true),'') email,nullif(current_setting('app.login_user_id',true),'') login_id`;
    assert(
      next[0]?.pid === pid &&
        !next[0].mode &&
        !next[0].email &&
        !next[0].login_id,
      'Reused physical connection context cleanup',
    );
  }
  report.checks.prismaSingleBackendCommitRollbackExceptionTimeoutClean = true;
} finally {
  await prisma.$disconnect();
}
const notices = [];
// Capture existing module's JSON plans locally. Raw notices/parameter values are
// never printed or exported; only sanitized structural metrics leave this process.
c.on('notice', (notice) => {
  const start = notice.message.indexOf('{');
  if (notice.message.includes('plan:') && start >= 0) {
    try {
      notices.push(JSON.parse(notice.message.slice(start)));
    } catch {
      report.planCaptureError = true;
    }
  }
});
const prefix = `auth-indexed-${randomUUID()}`;
let connected = false,
  transaction = false;
function assert(value, label) {
  if (!value) throw new Error(label);
}
function clean(value) {
  return typeof value === 'string'
    ? value.replace(/'[^']*'/g, "'<fixture-value>'")
    : value;
}
function shape(n) {
  return {
    type: n['Node Type'],
    relation: n['Relation Name'],
    index: n['Index Name'],
    indexCondition: clean(n['Index Cond']),
    rows: n['Actual Rows'],
    filtered: n['Rows Removed by Filter'],
    loops: n['Actual Loops'],
    startupMs: n['Actual Startup Time'],
    totalMs: n['Actual Total Time'],
    sharedHits: n['Shared Hit Blocks'],
    sharedReads: n['Shared Read Blocks'],
    children: (n.Plans ?? []).map(shape),
  };
}
function nodes(n) {
  return [n, ...(n.Plans ?? []).flatMap(nodes)];
}
function fullScan(n) {
  return nodes(n).some(
    (p) =>
      p['Relation Name'] === 'User' &&
      !p['Index Cond'] &&
      (Number(p['Actual Rows'] ?? 0) +
        Number(p['Rows Removed by Filter'] ?? 0)) *
        Number(p['Actual Loops'] ?? 1) >=
        20000,
  );
}
async function restored(db = c) {
  assert(baseline, 'Missing baseline');
  const ps = (
    await db.query(
      "SELECT tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname",
    )
  ).rows;
  const cols = (
    await db.query(
      "SELECT grantee,table_name,column_name,privilege_type FROM information_schema.column_privileges WHERE table_schema='public' AND grantee='hanoflow_runtime' ORDER BY table_name,column_name,privilege_type",
    )
  ).rows;
  const invitationPolicies = ps.filter(
    (p) => p.tablename === 'TenantInvitation',
  );
  const fixturePredicate = "(current_database() = 'hanoflow_test'::name)";
  assert(
    JSON.stringify(
      ps.filter((p) => p.tablename === 'SelfServiceCompanyCreation'),
    ) ===
      JSON.stringify(
        applied
          ? [
              {
                tablename: 'SelfServiceCompanyCreation',
                policyname: 'fixture_receipt_insert',
                permissive: 'PERMISSIVE',
                roles: '{hanoflow_test_fixture}',
                cmd: 'INSERT',
                qual: null,
                with_check: fixturePredicate,
              },
              {
                tablename: 'SelfServiceCompanyCreation',
                policyname: 'fixture_receipt_select',
                permissive: 'PERMISSIVE',
                roles: '{hanoflow_test_fixture}',
                cmd: 'SELECT',
                qual: fixturePredicate,
                with_check: null,
              },
            ]
          : [],
      ),
    'Creation receipt fixture policies restored',
  );
  assert(
    JSON.stringify(invitationPolicies) ===
      JSON.stringify(
        applied
          ? [
              {
                tablename: 'TenantInvitation',
                policyname: 'fixture_test_only',
                permissive: 'PERMISSIVE',
                roles: '{hanoflow_test_fixture}',
                cmd: 'ALL',
                qual: fixturePredicate,
                with_check: fixturePredicate,
              },
            ]
          : [],
      ),
    'Invitation fixture policy restoration',
  );
  assert(
    JSON.stringify(
      ps.filter(
        (p) =>
          !['TenantInvitation', 'SelfServiceCompanyCreation'].includes(
            p.tablename,
          ),
      ),
    ) === JSON.stringify(baseline.policies),
    'Policy restoration',
  );
  assert(
    JSON.stringify(cols) === JSON.stringify(baseline.columnGrants),
    'Grant restoration',
  );
  const ms = (
    await db.query(
      'SELECT migration_name,checksum,finished_at,rolled_back_at FROM "_prisma_migrations"',
    )
  ).rows.filter((m) => !m.rolled_back_at);
  assert(ms.length === (applied ? 8 : 5), 'Unexpected migration count');
  if (applied)
    assert(
      ms.some(
        (m) =>
          m.migration_name === '20261205120000_self_service_company_creation',
      ),
      'Missing creation receipt migration',
    );
  if (applied)
    assert(
      ms.some(
        (m) =>
          m.migration_name === '20261202140000_tenant_invitation_foundation',
      ),
      'Missing invitation migration',
    );
  for (const m of ms)
    assert(
      m.finished_at &&
        m.checksum ===
          createHash('sha256')
            .update(
              readFileSync(
                `prisma/migrations/${m.migration_name}/migration.sql`,
              ),
            )
            .digest('hex'),
      'Checksum preservation',
    );
  for (const [name, count] of Object.entries(baseline.counts)) {
    assert(/^[A-Za-z]+$/.test(name), 'Table allowlist');
    assert(
      Number(
        (await db.query(`SELECT count(*) n FROM public."${name}"`)).rows[0].n,
      ) === count,
      'Record preservation',
    );
  }
  assert(
    (
      await db.query(
        "SELECT to_regprocedure('hf_security.find_login_user_id(text)') IS NULL absent",
      )
    ).rows[0].absent === !applied,
    'Probe function rollback',
  );
}
async function context(mode, email, id = '') {
  await c.query(
    "SELECT set_config('app.access_path',$1,true),set_config('app.login_email',$2,true),set_config('app.login_user_id',$3,true),set_config('app.user_id',$3,true),set_config('app.tenant_id','',true)",
    [mode, email, id],
  );
}
async function lookup(email) {
  return (
    await c.query({
      name: 'hf27_indexed_selector',
      text: 'SELECT hf_security.find_login_user_id($1::text) AS id',
      values: [email],
    })
  ).rows[0].id;
}
async function internalCase(label, email, expected) {
  await context('auth_lookup', email);
  notices.length = 0;
  const start = performance.now();
  const id = await lookup(email);
  const wallMs = performance.now() - start;
  assert(id === expected, 'Selector result');
  const inside = notices.filter(
    (p) => p['Query Text']?.includes('SELECT u.id') && p.Plan,
  );
  assert(
    inside.length > 0 && !report.planCaptureError,
    'Missing actual nested function plan',
  );
  const actual = inside.at(-1);
  const user = nodes(actual.Plan).find((p) => p['Relation Name'] === 'User');
  const selective = Boolean(
    user?.['Index Cond'] &&
    user?.['Index Name'] === 'User_canonicalEmail_key' &&
    !fullScan(actual.Plan),
  );
  report.cases.push({
    label,
    returned: id === null ? 0 : 1,
    wallMs,
    nestedExecutionMs:
      actual['Execution Time'] ?? actual.Plan['Actual Total Time'],
    selective,
    actualInternalPlan: shape(actual.Plan),
  });
  assert(
    selective,
    'Canonical email did not use selective existing unique index',
  );
}
const normalize = (s) => s.replace(/\r\n/g, '\n').trim();
const runtimeQueryClient = {
  $queryRaw: (strings, ...values) =>
    c
      .query(
        strings.reduce(
          (text, fragment, index) =>
            text + (index ? '$' + index : '') + fragment,
          '',
        ),
        values,
      )
      .then((result) => result.rows),
};
let expectedSource, expectedOwnerPolicy;
async function contract() {
  // pg_get_expr qualifies names according to the caller's search_path. Use a
  // trusted deterministic rendering path, including during shadowing tests.
  await c.query('SET LOCAL search_path=pg_catalog,pg_temp');
  const fs = (
    await c.query(
      "SELECT p.oid,pg_get_userbyid(proowner) owner,prosecdef,provolatile,proisstrict,proleakproof,proretset,provariadic,pronargdefaults,proargtypes::text args,prorettype::regtype::text result,prokind,l.lanname language,proconfig,prosrc source FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang WHERE n.nspname='hf_security' AND p.proname='find_login_user_id'",
    )
  ).rows;
  assert(fs.length === 1, 'Exact selector signature');
  const f = fs[0];
  assert(
    f.owner === 'hanoflow_migrator' &&
      f.prosecdef &&
      f.provolatile === 's' &&
      f.proisstrict &&
      !f.proleakproof &&
      !f.proretset &&
      !f.provariadic &&
      !f.pronargdefaults &&
      f.args === '25' &&
      f.result === 'uuid' &&
      f.prokind === 'f' &&
      f.language === 'sql' &&
      JSON.stringify(f.proconfig) ===
        JSON.stringify(['search_path=pg_catalog, pg_temp']) &&
      normalize(f.source) === normalize(expectedSource),
    'Exact reviewed function contract',
  );
  const acl = (
    await c.query(
      "SELECT a.grantee::regrole::text grantee,a.grantor::regrole::text grantor,a.privilege_type,a.is_grantable FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a WHERE p.oid='hf_security.find_login_user_id(text)'::regprocedure ORDER BY a.grantee",
    )
  ).rows;
  assert(
    acl.length === 2 &&
      acl.every(
        (a) =>
          ['hanoflow_migrator', 'hanoflow_runtime'].includes(a.grantee) &&
          a.grantor === 'hanoflow_migrator' &&
          a.privilege_type === 'EXECUTE' &&
          !a.is_grantable,
      ),
    'Exact execution ACL',
  );
  const p = (
    await c.query(
      "SELECT p.polname,p.polcmd,p.polpermissive,pg_get_expr(p.polqual,p.polrelid) expression FROM pg_policy p WHERE p.polrelid='public.\"User\"'::regclass AND (0=ANY(p.polroles) OR EXISTS (SELECT 1 FROM unnest(p.polroles) x WHERE pg_has_role('hanoflow_migrator',x,'USAGE'))) ORDER BY polname",
    )
  ).rows;
  assert(
    p.length === 1 &&
      p[0].polname === 'user_auth_lookup_owner_select' &&
      p[0].polcmd === 'r' &&
      p[0].polpermissive &&
      p[0].expression === expectedOwnerPolicy,
    'Complete owner policy set',
  );
  const other = (
    await c.query(
      "SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','hf_security') AND p.prosecdef AND p.oid<>'hf_security.find_login_user_id(text)'::regprocedure AND has_function_privilege('hanoflow_runtime',p.oid,'EXECUTE')",
    )
  ).rows;
  assert(other.length === 0, 'Other executable definer function');
}
async function provisionWork(work) {
  await c.query('RESET SESSION AUTHORIZATION');
  await c.query('SET LOCAL ROLE hanoflow_migrator');
  try {
    return await work();
  } finally {
    await c.query('RESET ROLE');
    await c.query('SET SESSION AUTHORIZATION hanoflow_runtime');
  }
}
async function negativeContract(label, sql) {
  await provisionWork(async () => {
    await c.query('SAVEPOINT negative_contract');
    try {
      await c.query(sql);
      let rejected = false;
      try {
        await contract();
      } catch {
        rejected = true;
      }
      assert(rejected, 'Altered contract accepted');
      report.negativeContracts.push(label);
    } finally {
      await c.query('ROLLBACK TO SAVEPOINT negative_contract');
    }
  });
  await contract();
}
try {
  await c.connect();
  connected = true;
  const who = (await c.query('SELECT current_database() db,current_user role'))
    .rows[0];
  assert(
    who.db === 'hanoflow_test' && who.role === 'hanoflow',
    'Actual target',
  );
  await restored();
  report.extensionsBefore = (
    await c.query('SELECT extname FROM pg_extension ORDER BY extname')
  ).rows.map((r) => r.extname);
  await c.query('BEGIN');
  transaction = true;
  await c.query("SET LOCAL lock_timeout='750ms'");
  // Existing bundled diagnostic module, this backend only; no CREATE EXTENSION,
  // ALTER SYSTEM, preload setting, privilege grant or server configuration edit.
  await c.query("LOAD 'auto_explain'");
  await c.query("SET LOCAL auto_explain.log_min_duration='-1'");
  await c.query("SET LOCAL auto_explain.log_format='json'");
  await c.query("SET LOCAL auto_explain.log_level='notice'");
  await c.query('SET LOCAL auto_explain.log_parameter_max_length=0');
  await c.query('SET LOCAL auto_explain.log_nested_statements=on');
  await c.query('SET LOCAL auto_explain.log_analyze=on');
  await c.query('SET LOCAL auto_explain.log_buffers=on');
  await c.query('SET LOCAL auto_explain.log_timing=on');
  await c.query('SET LOCAL ROLE hanoflow_test_fixture');
  await c.query(
    `INSERT INTO public."User" (id,email,"canonicalEmail",status,"emailVerifiedAt")
    SELECT gen_random_uuid(),$1||'-'||n::text||'@example.test',$1||'-'||n::text||'@example.test','ACTIVE',clock_timestamp()
    FROM generate_series(1,20000) n`,
    [prefix],
  );
  const firstEmail = prefix + '-1@example.test',
    lastEmail = prefix + '-20000@example.test';
  const unicodeEmail = 'δοκιμή-' + prefix + '@example.test';
  const unicodeId = randomUUID();
  await c.query(
    'INSERT INTO public."User" (id,email,"canonicalEmail",status,"emailVerifiedAt") VALUES ($1,$2,$2,\'ACTIVE\',clock_timestamp())',
    [unicodeId, unicodeEmail],
  );
  const rows = (
    await c.query(
      'SELECT id,"canonicalEmail" FROM public."User" WHERE "canonicalEmail"=ANY($1)',
      [[firstEmail, lastEmail]],
    )
  ).rows;
  const first = rows.find((r) => r.canonicalEmail === firstEmail),
    last = rows.find((r) => r.canonicalEmail === lastEmail);
  assert(first && last, 'Owned fixtures missing');
  await c.query(
    'INSERT INTO public."PasswordCredential" ("userId","passwordHash") SELECT id,$2 FROM public."User" WHERE "canonicalEmail" LIKE $1',
    [prefix + '-%@example.test', 'probe-only-unsupported-encoded-value'],
  );
  const unreferencedId = randomUUID();
  await c.query(
    'INSERT INTO public."User" (id,email,"canonicalEmail",status,"emailVerifiedAt") VALUES ($1,$2,$2,\'ACTIVE\',clock_timestamp())',
    [unreferencedId, prefix + '-no-credential@example.test'],
  );
  await c.query('RESET ROLE');
  await c.query('ANALYZE public."User"');
  await c.query('ANALYZE public."PasswordCredential"');
  report.statistics = (
    await c.query(
      "SELECT relname,reltuples FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('User','PasswordCredential') ORDER BY relname",
    )
  ).rows;
  report.fixtureRows = 20002;
  report.index = (
    await c.query(
      "SELECT pg_get_indexdef(i.indexrelid) definition,a.attcollation::regcollation::text collation,opc.opcname operator_class FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=i.indkey[0] JOIN pg_opclass opc ON opc.oid=i.indclass[0] WHERE c.relname='User_canonicalEmail_key'",
    )
  ).rows[0];
  assert(
    report.index?.collation === '"C"',
    'Unexpected canonical index collation',
  );
  await c.query('SET LOCAL ROLE hanoflow_migrator');
  const sql = readFileSync(candidatePath, 'utf8');
  assert(
    (sql.match(/^BEGIN;$/gm) ?? []).length === 1 &&
      (sql.match(/^COMMIT;$/gm) ?? []).length === 1,
    'Candidate boundaries',
  );
  if (!applied)
    await c.query(sql.replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, ''));
  expectedSource = sql.match(
    /CREATE FUNCTION hf_security\.find_login_user_id[\s\S]*?AS \$\$([\s\S]*?)\$\$;/,
  )?.[1];
  assert(expectedSource, 'Reviewed selector body');
  expectedOwnerPolicy = (
    await c.query(
      "SELECT pg_get_expr(polqual,polrelid) expression FROM pg_policy WHERE polrelid='public.\"User\"'::regclass AND polname='user_auth_lookup_owner_select'",
    )
  ).rows[0].expression;
  report.ownerPolicyExpression = expectedOwnerPolicy;
  report.policyManifest = (
    await c.query(
      "SELECT q.tablename,q.policyname,q.permissive,q.roles,q.cmd,q.qual,q.with_check FROM pg_policies q JOIN pg_namespace n ON n.nspname=q.schemaname JOIN pg_class t ON t.relnamespace=n.oid AND t.relname=q.tablename JOIN pg_policy p ON p.polrelid=t.oid AND p.polname=q.policyname WHERE q.schemaname='public' AND q.tablename IN ('User','PasswordCredential') AND EXISTS (SELECT 1 FROM unnest(p.polroles) x WHERE CASE WHEN x=0 THEN true ELSE pg_has_role('hanoflow_runtime',x,'USAGE') OR pg_has_role('hanoflow_migrator',x,'USAGE') END) ORDER BY q.tablename,q.policyname",
    )
  ).rows;
  assert(
    report.policyManifest.length === 5,
    'Exact credential/user policy manifest',
  );
  report.columnManifest = (
    await c.query(
      "SELECT table_name,column_name,privilege_type FROM information_schema.column_privileges WHERE table_schema='public' AND grantee='hanoflow_runtime' ORDER BY table_name,column_name,privilege_type",
    )
  ).rows;
  report.functionDefinitionSha256 = createHash('sha256')
    .update(
      normalize(
        (
          await c.query(
            "SELECT pg_get_functiondef('hf_security.find_login_user_id(text)'::regprocedure) definition",
          )
        ).rows[0].definition,
      ),
    )
    .digest('hex');
  report.dependencyDefinitions = [];
  for (const signature of [
    'hf_security.login_email()',
    'hf_security.immutable_credential_user_id()',
  ]) {
    const definition = (
      await c.query('SELECT pg_get_functiondef($1::regprocedure) definition', [
        signature,
      ])
    ).rows[0].definition;
    report.dependencyDefinitions.push({
      signature,
      sha256: createHash('sha256').update(normalize(definition)).digest('hex'),
    });
  }
  await c.query('RESET ROLE');
  report.function = (
    await c.query(
      "SELECT p.proname,pg_get_userbyid(p.proowner) owner,p.prosecdef,p.provolatile,p.proisstrict,p.proleakproof,l.lanname language,p.proconfig,p.proacl,pg_get_function_identity_arguments(p.oid) arguments,pg_get_function_result(p.oid) result FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang WHERE n.nspname='hf_security' AND p.proname='find_login_user_id'",
    )
  ).rows[0];
  assert(
    report.function?.owner === 'hanoflow_migrator' &&
      report.function.prosecdef &&
      report.function.proisstrict &&
      !report.function.proleakproof &&
      report.function.language === 'sql' &&
      report.function.provolatile === 's' &&
      report.function.result === 'uuid' &&
      JSON.stringify(report.function.proconfig) ===
        JSON.stringify(['search_path=pg_catalog, pg_temp']),
    'Function contract',
  );
  report.execution = (
    await c.query(
      "SELECT rolname,has_function_privilege(oid,'hf_security.find_login_user_id(text)','EXECUTE') allowed FROM pg_roles WHERE rolname IN ('hanoflow_runtime','hanoflow_migrator','hanoflow_bootstrap','hanoflow_test_fixture') ORDER BY rolname",
    )
  ).rows;
  assert(
    report.execution.every(
      (r) =>
        r.allowed ===
        (r.rolname === 'hanoflow_runtime' || r.rolname === 'hanoflow_migrator'),
    ),
    'Unexpected effective execution grant',
  );
  assert(
    !(
      await c.query(
        "SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a WHERE p.oid='hf_security.find_login_user_id(text)'::regprocedure AND a.grantee=0 AND a.privilege_type='EXECUTE'",
      )
    ).rowCount,
    'PUBLIC execution',
  );
  // Shadow relation lives only in this administrative probe session. The real
  // function qualifies public.User, and runtime receives no TEMP/DDL privilege.
  await c.query('CREATE TEMP TABLE "User" (id uuid,"canonicalEmail" text)');
  await c.query('INSERT INTO pg_temp."User" VALUES ($1,$2)', [
    randomUUID(),
    lastEmail,
  ]);
  await c.query("SET LOCAL auto_explain.log_min_duration='0'");
  await c.query('SET SESSION AUTHORIZATION hanoflow_runtime');
  report.caller = (
    await c.query('SELECT current_user role,session_user login')
  ).rows[0];
  assert(
    report.caller.role === 'hanoflow_runtime' &&
      report.caller.login === 'hanoflow_runtime',
    'Actual runtime caller',
  );
  await contract();
  await c.query('SET LOCAL search_path=pg_temp,public,hf_security,pg_catalog');
  await internalCase('first', firstEmail, first.id);
  await internalCase('last', lastEmail, last.id);
  await internalCase('missing', prefix + '-absent@example.test', null);
  await internalCase('unicode', unicodeEmail, unicodeId);
  for (let i = 0; i < 8; i++)
    await internalCase(
      'prepared-' + i,
      i % 2 ? lastEmail : firstEmail,
      i % 2 ? last.id : first.id,
    );
  report.checks.shadowedRelationIgnored = true;
  for (const [label, mode, ctx, arg] of [
    ['missing-path', '', lastEmail, lastEmail],
    ['wrong-path', 'wrong', lastEmail, lastEmail],
    ['identity-context', 'session', lastEmail, lastEmail],
    ['tenant-context', 'tenant', lastEmail, lastEmail],
    ['missing-email', 'auth_lookup', '', lastEmail],
    ['malformed-email', 'auth_lookup', 'INVALID', lastEmail],
    ['oversized', 'auth_lookup', 'a'.repeat(1017), 'a'.repeat(1017)],
    [
      'noncanonical',
      'auth_lookup',
      lastEmail.toUpperCase(),
      lastEmail.toUpperCase(),
    ],
    ['conflict', 'auth_lookup', firstEmail, lastEmail],
    ['null-input', 'auth_lookup', lastEmail, null],
  ]) {
    await context(mode, ctx);
    assert((await lookup(arg)) === null, 'Context fail-closed: ' + label);
  }
  report.checks.contextFailuresClosed = true;
  await context('auth_lookup', lastEmail, last.id);
  // Actual Prisma-generated identifier queries, not another unfiltered User scan.
  report.applicationPlans = [];
  const completeStart = performance.now();
  assert(
    (await lookup(lastEmail)) === last.id,
    'Complete application selector',
  );
  for (const kind of ['user', 'credential']) {
    const q = captures[kind];
    assert(q.values.includes(captureId), 'Captured identifier parameter');
    const params = q.values.map((v) => (v === captureId ? last.id : v));
    const rows = await c.query(q.text, params);
    assert(rows.rowCount === 1, 'Bound application row');
    const plan = (
      await c.query('EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ' + q.text, params)
    ).rows[0]['QUERY PLAN'][0];
    assert(
      !fullScan(plan.Plan) && nodes(plan.Plan).some((n) => n['Index Cond']),
      'Unbounded subsequent identifier lookup',
    );
    report.applicationPlans.push({
      kind,
      generatedSqlSha256: createHash('sha256').update(q.text).digest('hex'),
      executionMs: plan['Execution Time'],
      plan: shape(plan.Plan),
    });
  }
  report.completeApplicationLookupMs = performance.now() - completeStart;
  report.lockedPlans = [];
  for (const [kind, text] of [
    [
      'user',
      'SELECT id,status,"emailVerifiedAt" FROM public."User" WHERE id=$1::uuid FOR UPDATE',
    ],
    [
      'credential',
      'SELECT "userId","passwordHash","passwordChangedAt","updatedAt" FROM public."PasswordCredential" WHERE "userId"=$1::uuid FOR SHARE',
    ],
  ]) {
    const plan = (
      await c.query('EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ' + text, [last.id])
    ).rows[0]['QUERY PLAN'][0];
    assert(
      !fullScan(plan.Plan) && nodes(plan.Plan).some((n) => n['Index Cond']),
      'Unbounded locked revalidation',
    );
    report.lockedPlans.push({
      kind,
      executionMs: plan['Execution Time'],
      plan: shape(plan.Plan),
    });
  }
  await c.query('SAVEPOINT identifier_protection');
  let immutable = false;
  try {
    await c.query(
      'UPDATE public."PasswordCredential" SET "userId"=$1 WHERE "userId"=$2',
      [unreferencedId, last.id],
    );
  } catch (e) {
    assert(e.code === '23514', 'Identifier guard error');
    immutable = true;
  } finally {
    await c.query('ROLLBACK TO SAVEPOINT identifier_protection');
  }
  assert(immutable, 'Identifier reassignment accepted');
  report.checks.identifierReassignmentRejected = true;
  await context('auth_lookup', firstEmail, last.id);
  assert(
    (
      await c.query(
        'SELECT "passwordHash" FROM public."PasswordCredential" WHERE "userId"=$1',
        [last.id],
      )
    ).rowCount === 0,
    'Selector/context binding',
  );
  for (const mode of ['session', 'tenant']) {
    await context(mode, lastEmail, last.id);
    assert(
      (
        await c.query(
          'SELECT "passwordHash" FROM public."PasswordCredential" WHERE "userId"=$1',
          [last.id],
        )
      ).rowCount === 0,
      'Ordinary context credential visibility',
    );
  }
  report.checks.ordinaryContextsCannotReadCredentials = true;
  await context('auth_lookup', lastEmail, last.id);
  await c.query(
    "SELECT set_config('app.login_email','',true),set_config('app.login_user_id','',true),set_config('app.access_path','session',true)",
  );
  assert(
    (
      await c.query(
        'SELECT "passwordHash" FROM public."PasswordCredential" WHERE "userId"=$1',
        [last.id],
      )
    ).rowCount === 0,
    'Lookup to session transition',
  );
  report.checks.lookupToSessionDropsCredentialVisibility = true;
  await context('auth_lookup', lastEmail, last.id);
  await provisionWork(() =>
    c.query('ALTER POLICY user_runtime_select ON public."User" USING (false)'),
  );
  assert(
    (await c.query('SELECT id FROM public."User" WHERE id=$1', [last.id]))
      .rowCount === 0,
    'Runtime deny proof',
  );
  assert(
    (await lookup(lastEmail)) === last.id,
    'Effective owner identity proof',
  );
  await provisionWork(() =>
    c.query(
      'ALTER POLICY user_auth_lookup_owner_select ON public."User" USING (false)',
    ),
  );
  assert((await lookup(lastEmail)) === null, 'FORCE RLS owner policy proof');
  await provisionWork(() =>
    c.query(
      'ALTER POLICY user_auth_lookup_owner_select ON public."User" USING (current_setting(\'app.access_path\',true)=\'auth_lookup\' AND "canonicalEmail"=hf_security.login_email())',
    ),
  );
  assert((await lookup(lastEmail)) === last.id, 'Restored owner policy proof');
  report.checks.effectiveOwnerAndForceRlsProven = true;
  // The owner-identity experiment deliberately denies ordinary User reads.
  // Restore the reviewed runtime policy before testing the complete application
  // verifier; all of this remains inside the outer rollback-only transaction.
  const reviewedUserPolicy = report.policyManifest.find(
    (p) => p.policyname === 'user_runtime_select',
  ).qual;
  await provisionWork(() =>
    c.query(
      'ALTER POLICY user_runtime_select ON public."User" USING (' +
        reviewedUserPolicy +
        ')',
    ),
  );
  await negativeContract(
    'unsafe-search-path',
    'ALTER FUNCTION hf_security.find_login_user_id(text) SET search_path=public',
  );
  await negativeContract(
    'public-execute',
    'GRANT EXECUTE ON FUNCTION hf_security.find_login_user_id(text) TO PUBLIC',
  );
  await negativeContract(
    'modified-definition',
    "CREATE OR REPLACE FUNCTION hf_security.find_login_user_id(p_canonical_email text) RETURNS uuid LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS 'SELECT NULL::uuid'",
  );
  await negativeContract(
    'additional-executable-definer',
    'ALTER FUNCTION hf_security.login_email() SECURITY DEFINER',
  );
  await c.query('RESET SESSION AUTHORIZATION');
  await c.query('SAVEPOINT owner_contract');
  await c.query(
    'ALTER FUNCTION hf_security.find_login_user_id(text) OWNER TO hanoflow',
  );
  let ownerRejected = false;
  try {
    await contract();
  } catch {
    ownerRejected = true;
  }
  assert(ownerRejected, 'Altered owner accepted');
  await c.query('ROLLBACK TO SAVEPOINT owner_contract');
  report.negativeContracts.push('altered-owner');
  await c.query('SET SESSION AUTHORIZATION hanoflow_runtime');
  await contract();
  report.verifierPolicies = (
    await c.query(
      "SELECT q.tablename,q.policyname,q.permissive,q.roles::text,q.cmd,q.qual,q.with_check FROM pg_policies q JOIN pg_namespace n ON n.nspname=q.schemaname JOIN pg_class t ON t.relnamespace=n.oid AND t.relname=q.tablename JOIN pg_policy p ON p.polrelid=t.oid AND p.polname=q.policyname WHERE q.schemaname='public' AND q.tablename IN ('User','PasswordCredential') AND EXISTS (SELECT 1 FROM unnest(p.polroles) x WHERE CASE WHEN x=0 THEN true ELSE pg_has_role('hanoflow_runtime',x,'USAGE') OR pg_has_role('hanoflow_migrator',x,'USAGE') END) ORDER BY q.tablename,q.policyname",
    )
  ).rows;
  await verifyAuthLookupContract(runtimeQueryClient);
  await verifyRuntimeIdentity(runtimeQueryClient);
  report.checks.applicationRuntimeVerifierPassed = true;
  report.status = 'rollback_probe_passed';
} catch (e) {
  report.status = 'probe_failed';
  report.errorCode = typeof e.code === 'string' ? e.code : e.message;
  process.exitCode = 1;
} finally {
  if (transaction) {
    await c.query('ROLLBACK');
    transaction = false;
  }
  if (connected) {
    // ANALYZE relation-size statistics are maintenance metadata; recompute them
    // against the restored empty test tables after rolling back owned fixtures.
    await c.query('ANALYZE public."User"');
    await c.query('ANALYZE public."PasswordCredential"');
    await restored();
    report.baselineRestored = true;
    report.extensionsAfter = (
      await c.query('SELECT extname FROM pg_extension ORDER BY extname')
    ).rows.map((r) => r.extname);
    assert(
      JSON.stringify(report.extensionsBefore) ===
        JSON.stringify(report.extensionsAfter),
      'Extension preservation',
    );
    await c.end();
    const independent = new pg.Client({
      connectionString: url.toString(),
      connectionTimeoutMillis: 2000,
      statement_timeout: 2000,
      query_timeout: 3000,
    });
    try {
      await independent.connect();
      await restored(independent);
      assert(
        Number(
          (
            await independent.query(
              "SELECT count(*) n FROM pg_settings WHERE name LIKE 'auto_explain.%'",
            )
          ).rows[0].n,
        ) === 0,
        'No diagnostic configuration persisted',
      );
      report.independentBaselineRestored = true;
    } finally {
      await independent.end();
    }
  }
}
writeFileSync(outputPath, JSON.stringify(report, null, 2) + '\n');
console.log(
  JSON.stringify({
    status: report.status,
    errorCode: report.errorCode,
    cases: report.cases.map((p) => ({
      label: p.label,
      selective: p.selective,
      returned: p.returned,
      wallMs: p.wallMs,
    })),
    baselineRestored: report.baselineRestored,
  }),
);
if (report.status !== 'rollback_probe_passed') process.exitCode = 1;
