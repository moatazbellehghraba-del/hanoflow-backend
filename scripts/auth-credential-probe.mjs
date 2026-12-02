import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import { parse } from 'dotenv';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';

// Controlled compatibility probe, never application code. All fixture data, DDL,
// grants and session-authorization changes are in ONE always-rolled-back test
// transaction. No migration history entry or development change is made.
const report = { status: 'pending', fixtureRows: 20000, cases: [] };
const candidatePath = 'docs/development/TASK-2.7-CREDENTIAL-CANDIDATE.sql';
const admin = parse(readFileSync('.env'));
const runtime = parse(readFileSync('.env.test-runtime'));
const baseline = JSON.parse(
  readFileSync('docs/development/TASK-2.6-VERIFICATION.json'),
).databases.find((d) => d.database === 'hanoflow_test');
function target(raw, user) {
  const u = new URL(raw);
  if (
    u.hostname !== '127.0.0.1' ||
    u.port !== '5434' ||
    u.pathname !== '/hanoflow_test' ||
    decodeURIComponent(u.username) !== user
  )
    throw new Error('Unsafe credential probe target');
  return u;
}
target(admin.TEST_DATABASE_URL, 'hanoflow');
target(runtime.TEST_DATABASE_URL, 'hanoflow_runtime');

let generated;
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: runtime.TEST_DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: 2000,
    statement_timeout: 2000,
    query_timeout: 3000,
  }),
  log: [{ emit: 'event', level: 'query' }],
});
prisma.$on('query', (event) => {
  if (event.query.includes('"User"'))
    generated = { text: event.query, values: JSON.parse(event.params) };
});
try {
  const who =
    await prisma.$queryRaw`SELECT current_database() db,current_user role,session_user login`;
  if (
    who[0]?.db !== 'hanoflow_test' ||
    who[0]?.role !== 'hanoflow_runtime' ||
    who[0]?.login !== 'hanoflow_runtime'
  )
    throw new Error('Unexpected actual runtime');
  await prisma.user.findMany({
    select: { id: true, status: true, emailVerifiedAt: true },
    take: 2,
  });
} finally {
  await prisma.$disconnect();
}
if (
  !generated ||
  !/^SELECT\b/.test(generated.text) ||
  generated.text.includes(';')
)
  throw new Error('Missing bounded Prisma lookup query');
report.prismaQuerySha256 = createHash('sha256')
  .update(generated.text)
  .digest('hex');

const c = new pg.Client({
  connectionString: admin.TEST_DATABASE_URL,
  connectionTimeoutMillis: 2000,
  statement_timeout: 2000,
  query_timeout: 3000,
});
let connected = false;
let transaction = false;
const prefix = `auth-probe-${randomUUID()}`;
function shape(node) {
  return {
    type: node['Node Type'],
    relation: node['Relation Name'],
    index: node['Index Name'],
    rows: node['Actual Rows'],
    removed: node['Rows Removed by Filter'],
    indexConditionPresent: Boolean(node['Index Cond']),
    loops: node['Actual Loops'],
    children: (node.Plans ?? []).map(shape),
  };
}
function scansUser(node) {
  // An Index Scan without a seek condition can still walk every account. Do not
  // mistake a full primary-key index scan for an indexed canonical-email lookup.
  return (
    (node['Relation Name'] === 'User' &&
      !node['Index Cond'] &&
      (Number(node['Actual Rows'] ?? 0) +
        Number(node['Rows Removed by Filter'] ?? 0)) *
        Number(node['Actual Loops'] ?? 1) >=
        report.fixtureRows) ||
    (node.Plans ?? []).some(scansUser)
  );
}
async function snapshotMatches() {
  if (!baseline) throw new Error('Missing accepted baseline');
  const policies = (
    await c.query(
      "SELECT tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname",
    )
  ).rows;
  const cols = (
    await c.query(
      "SELECT grantee,table_name,column_name,privilege_type FROM information_schema.column_privileges WHERE table_schema='public' AND grantee='hanoflow_runtime' ORDER BY table_name,column_name,privilege_type",
    )
  ).rows;
  if (
    JSON.stringify(policies) !== JSON.stringify(baseline.policies) ||
    JSON.stringify(cols) !== JSON.stringify(baseline.columnGrants)
  )
    throw new Error('Baseline policy/column-grant mismatch');
  const migrations = (
    await c.query(
      'SELECT migration_name,checksum,finished_at,rolled_back_at FROM "_prisma_migrations"',
    )
  ).rows.filter((m) => !m.rolled_back_at);
  if (migrations.length !== 5) throw new Error('Unexpected migration history');
  for (const m of migrations)
    if (
      !m.finished_at ||
      m.checksum !==
        createHash('sha256')
          .update(
            readFileSync(`prisma/migrations/${m.migration_name}/migration.sql`),
          )
          .digest('hex')
    )
      throw new Error('Migration checksum mismatch');
  for (const name of ['User', 'PasswordCredential'])
    if (
      Number((await c.query(`SELECT count(*) n FROM "${name}"`)).rows[0].n) !==
      0
    )
      throw new Error('Unexpected existing credential data');
}
try {
  await c.connect();
  connected = true;
  const who = (await c.query('SELECT current_database() db,current_user role'))
    .rows[0];
  if (who.db !== 'hanoflow_test' || who.role !== 'hanoflow')
    throw new Error('Wrong provisioning boundary');
  await snapshotMatches();
  await c.query('BEGIN');
  transaction = true;
  await c.query("SET LOCAL lock_timeout='750ms'");
  await c.query('SET LOCAL ROLE hanoflow_test_fixture');
  await c.query(
    `INSERT INTO "User" (id,email,"canonicalEmail",status,"emailVerifiedAt")
    SELECT gen_random_uuid(),$1||'-'||n::text||'@example.test',
      $1||'-'||n::text||'@example.test','ACTIVE',clock_timestamp()
    FROM generate_series(1,20000) n`,
    [prefix],
  );
  const emails = [prefix + '-1@example.test', prefix + '-20000@example.test'];
  const owned = (
    await c.query(
      'SELECT id,"canonicalEmail" FROM "User" WHERE "canonicalEmail"=ANY($1)',
      [emails],
    )
  ).rows;
  const first = owned.find((r) => r.canonicalEmail === emails[0]);
  const last = owned.find((r) => r.canonicalEmail === emails[1]);
  if (!first || !last) throw new Error('Missing owned probe fixture');
  // Nonsecret deliberately unsupported fixture value; no password is created,
  // verified, logged or persisted by this probe.
  await c.query(
    'INSERT INTO "PasswordCredential" ("userId","passwordHash") VALUES ($1,$2)',
    [last.id, 'probe-only-invalid-encoded-value'],
  );
  await c.query('RESET ROLE');
  await c.query('SET LOCAL ROLE hanoflow_migrator');
  const sql = readFileSync(candidatePath, 'utf8');
  if (
    (sql.match(/^BEGIN;$/gm) ?? []).length !== 1 ||
    (sql.match(/^COMMIT;$/gm) ?? []).length !== 1
  )
    throw new Error('Unexpected candidate transaction boundaries');
  await c.query(sql.replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, ''));
  await c.query('RESET ROLE');
  await c.query('SET SESSION AUTHORIZATION hanoflow_runtime');
  const actual = (await c.query('SELECT current_user role,session_user login'))
    .rows[0];
  if (actual.role !== 'hanoflow_runtime' || actual.login !== 'hanoflow_runtime')
    throw new Error('Probe did not use actual runtime authority');
  report.authority = actual;
  await c.query(
    "SELECT set_config('app.access_path','auth_lookup',true),set_config('app.user_id','',true),set_config('app.tenant_id','',true)",
  );
  for (const [label, email, expected] of [
    ['first', emails[0], 1],
    ['last', emails[1], 1],
    ['missing', prefix + '-absent@example.test', 0],
    ['missing_take_one', prefix + '-absent@example.test', 0],
    ['missing_explicit_mode', prefix + '-absent@example.test', 0],
  ]) {
    await c.query("SELECT set_config('app.login_email',$1,true)", [email]);
    let query = generated;
    if (label === 'missing_take_one') {
      if (!/LIMIT \$1\b/.test(generated.text))
        throw new Error('Unexpected Prisma limit parameter');
      query = {
        text: generated.text,
        values: [1, ...generated.values.slice(1)],
      };
    }
    if (label === 'missing_explicit_mode')
      query = {
        text: 'SELECT id,status,"emailVerifiedAt" FROM public."User" WHERE current_setting(\'app.access_path\',true)=\'auth_lookup\' LIMIT $1',
        values: [1],
      };
    const rows = (
      await c.query({ name: 'hf27_approved_lookup_' + label, ...query })
    ).rows;
    if (rows.length !== expected) throw new Error('Lookup isolation failure');
    const plan = (
      await c.query(
        'EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ' + query.text,
        query.values,
      )
    ).rows[0]['QUERY PLAN'][0];
    report.cases.push({
      label,
      visibleRows: rows.length,
      executionMs: plan['Execution Time'],
      fullUserScan: scansUser(plan.Plan),
      plan: shape(plan.Plan),
    });
  }
  await c.query(
    "SELECT set_config('app.login_email',$1,true),set_config('app.login_user_id',$2,true),set_config('app.user_id',$2,true)",
    [emails[1], last.id],
  );
  const credential = await c.query(
    'SELECT "userId","passwordHash","passwordChangedAt","updatedAt" FROM "PasswordCredential" WHERE "userId"=$1 FOR SHARE',
    [last.id],
  );
  report.hiddenColumnPredicateWorks = credential.rowCount === 1;
  await c.query(
    'SELECT id,status,"emailVerifiedAt" FROM "User" WHERE id=$1 FOR UPDATE',
    [last.id],
  );
  await c.query('SAVEPOINT immutable_identifier');
  let immutable = false;
  try {
    await c.query(
      'UPDATE "PasswordCredential" SET "userId"=$1 WHERE "userId"=$2',
      [first.id, last.id],
    );
  } catch (e) {
    if (e.code !== '23514') throw e;
    immutable = true;
  } finally {
    await c.query('ROLLBACK TO SAVEPOINT immutable_identifier');
  }
  if (!immutable)
    throw new Error('Credential identifier reassignment accepted');
  report.lockingAndIdentifierProtectionWork = true;
  await c.query("SELECT set_config('app.access_path','session',true)");
  if (
    (await c.query('SELECT "passwordHash" FROM "PasswordCredential"'))
      .rowCount !== 0
  )
    throw new Error('Credential visibility outside lookup');
  report.ordinarySessionCredentialVisibilityDenied = true;
  report.status = report.cases.some((p) => p.fullUserScan)
    ? 'blocked_unbounded_user_scan'
    : 'candidate_passed_initial_probe';
} catch (e) {
  report.status = 'probe_failed';
  report.errorCode = typeof e.code === 'string' ? e.code : 'SAFEGUARD';
  process.exitCode = 1;
} finally {
  if (transaction) {
    await c.query('ROLLBACK');
    transaction = false;
  }
  if (connected) {
    await snapshotMatches();
    report.baselineRestored = true;
    await c.end();
  }
}
writeFileSync(
  'docs/development/TASK-2.7-CREDENTIAL-PROBE.json',
  JSON.stringify(report, null, 2) + '\n',
);
console.log(
  JSON.stringify({
    status: report.status,
    fixtureRows: report.fixtureRows,
    cases: report.cases.map((p) => ({
      label: p.label,
      rows: p.visibleRows,
      fullUserScan: p.fullUserScan,
      executionMs: p.executionMs,
    })),
    hiddenColumnPredicateWorks: report.hiddenColumnPredicateWorks,
    lockingAndIdentifierProtectionWork:
      report.lockingAndIdentifierProtectionWork,
    baselineRestored: report.baselineRestored,
  }),
);
if (report.status !== 'candidate_passed_initial_probe') process.exitCode = 1;
