import {
  readFileSync,
  writeFileSync,
  existsSync,
  unlinkSync,
  readdirSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { parse } from 'dotenv';
import pg from 'pg';
import { Redis } from 'ioredis';
import { verifyRuntimeIdentity } from '../dist/infrastructure/database/runtime-identity.js';

// Read-only controlled verification; this tool never applies SQL or changes roles.
const before = process.argv.includes('--before-development');
const output = before
  ? 'docs/development/TASK-2.7-PRE-DEVELOPMENT.json'
  : 'docs/development/TASK-2.7-VERIFICATION.json';
const original = JSON.parse(
  readFileSync('docs/development/TASK-2.6-VERIFICATION.json'),
);
const sixth = '20261127220000_authentication_credential_access';
const assert = (ok, reason) => {
  if (!ok)
    throw Object.assign(new Error('Verification refused'), {
      safeReason: reason,
    });
};
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const adapter = (c) => ({
  $queryRaw: async (strings, ...values) =>
    (
      await c.query(
        strings.reduce((s, p, i) => s + (i ? '$' + i : '') + p, ''),
        values,
      )
    ).rows,
});
const protectedKeys = [
  'roles',
  'memberships',
  'databaseAcl',
  'tables',
  'grants',
  'fixtureDevelopmentConnect',
  'schemas',
  'constraints',
  'defaultPrivileges',
  'counts',
];
try {
  assert(
    process.argv.slice(2).every((v) => v === '--before-development'),
    'Unexpected verification argument',
  );
  const gate = JSON.parse(
    readFileSync('docs/development/TASK-2.7-ACCEPTANCE.json', 'utf8').replace(
      /^\uFEFF/,
      '',
    ),
  );
  assert(
    gate.accepted === true && gate.steps.every((s) => s.exitCode === 0),
    'Complete test acceptance is required',
  );
  const expectedNames = original.databases
    .find((d) => d.database === 'hanoflow')
    .migrations.filter((m) => !m.rolled_back_at)
    .map((m) => m.migration_name)
    .concat(sixth)
    .sort();
  const names = readdirSync('prisma/migrations', { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  assert(equal(names, expectedNames), 'Unexpected migration directory');
  const temporary = 'scripts/.auth-catalog-report.tmp.mjs';
  assert(!existsSync(temporary), 'Unexpected temporary report file');
  try {
    writeFileSync(
      temporary,
      readFileSync('scripts/database-security-report.mjs', 'utf8').replace(
        'docs/development/TASK-2.6-VERIFICATION.json',
        output,
      ),
      { flag: 'wx' },
    );
    execFileSync(process.execPath, [temporary], { stdio: 'inherit' });
  } finally {
    if (existsSync(temporary)) unlinkSync(temporary);
  }
  const report = JSON.parse(readFileSync(output));
  const admin = parse(readFileSync('.env'));
  let cluster;
  for (const data of report.databases) {
    const baseline = original.databases.find(
      (d) => d.database === data.database,
    );
    assert(baseline, 'Missing accepted baseline');
    for (const key of protectedKeys)
      assert(
        equal(data[key], baseline[key]),
        data.database + ': unexpected ' + key,
      );
    const active = data.migrations.filter((m) => !m.rolled_back_at);
    const expectCount = before && data.database === 'hanoflow' ? 5 : 6;
    assert(
      active.length === expectCount &&
        data.migrations.every((m) => m.finished_at || m.rolled_back_at),
      data.database + ': migration state mismatch',
    );
    for (const m of baseline.migrations.filter((m) => !m.rolled_back_at))
      assert(
        active.some(
          (a) =>
            a.migration_name === m.migration_name && a.checksum === m.checksum,
        ),
        data.database + ': historical migration mismatch',
      );
    for (const key of ['functions', 'triggers', 'policies']) {
      const id = (x) =>
        key === 'functions'
          ? x.proname
          : key === 'triggers'
            ? x.tgname
            : x.tablename + '.' + x.policyname;
      for (const row of baseline[key]) {
        if (
          expectCount === 6 &&
          key === 'policies' &&
          row.policyname === 'user_runtime_select'
        )
          continue;
        assert(
          equal(
            data[key].find((x) => id(x) === id(row)),
            row,
          ),
          data.database + ': historical ' + key + ' drift',
        );
      }
      if (expectCount === 5)
        assert(
          equal(data[key], baseline[key]),
          data.database + ': development baseline changed early',
        );
    }
    if (expectCount === 5)
      assert(
        equal(data.columnGrants, baseline.columnGrants),
        'Development column privileges changed early',
      );
    const rawAdmin =
      data.database === 'hanoflow'
        ? admin.DATABASE_URL
        : admin.TEST_DATABASE_URL;
    const c = new pg.Client({
      connectionString: rawAdmin,
      connectionTimeoutMillis: 2000,
      statement_timeout: 2000,
      query_timeout: 3000,
    });
    try {
      await c.connect();
      await c.query('BEGIN READ ONLY');
      const identity = (
        await c.query(
          "SELECT current_database() database,current_user administration_role,session_user administration_login,(SELECT oid FROM pg_database WHERE datname=current_database()) database_oid,current_setting('server_version_num') server_version,inet_server_addr() server_address,inet_server_port() internal_port,(SELECT system_identifier::text FROM pg_control_system()) cluster_identifier",
        )
      ).rows[0];
      assert(
        identity.database === data.database &&
          identity.administration_role === 'hanoflow' &&
          identity.administration_login === 'hanoflow' &&
          Number(identity.server_version) >= 180000 &&
          Number(identity.server_version) < 190000,
        'Actual administration/server identity mismatch',
      );
      if (cluster)
        assert(
          cluster === identity.cluster_identifier,
          'Databases are not on the same approved cluster',
        );
      cluster = identity.cluster_identifier;
      data.identity = identity;
      await c.query('ROLLBACK');
    } finally {
      await c.end();
    }
    const v = parse(
      readFileSync(
        data.database === 'hanoflow' ? '.env.runtime' : '.env.test-runtime',
      ),
    );
    const raw =
      data.database === 'hanoflow' ? v.DATABASE_URL : v.TEST_DATABASE_URL;
    const u = new URL(raw);
    assert(
      u.hostname === '127.0.0.1' &&
        u.port === '5434' &&
        u.pathname === '/' + data.database &&
        u.username === 'hanoflow_runtime',
      'Runtime URL guard',
    );
    const runtime = new pg.Client({
      connectionString: raw,
      connectionTimeoutMillis: 2000,
      statement_timeout: 2000,
      query_timeout: 3000,
    });
    try {
      await runtime.connect();
      await runtime.query('BEGIN READ ONLY');
      const who = (
        await runtime.query(
          'SELECT current_user role,session_user login,current_database() database',
        )
      ).rows[0];
      assert(
        who.role === 'hanoflow_runtime' &&
          who.login === who.role &&
          who.database === data.database,
        'Actual restricted identity mismatch',
      );
      if (expectCount === 6) await verifyRuntimeIdentity(adapter(runtime));
      else {
        const legacy = 'scripts/.auth-baseline-runtime.tmp.ts';
        assert(!existsSync(legacy), 'Unexpected baseline verifier file');
        try {
          writeFileSync(
            legacy,
            execFileSync('git', [
              'show',
              '7cd0a9e:src/infrastructure/database/runtime-identity.ts',
            ]),
            { flag: 'wx' },
          );
          const { verifyRuntimeIdentity: verifyBaseline } = await import(
            new URL('./.auth-baseline-runtime.tmp.ts', import.meta.url)
          );
          await verifyBaseline(adapter(runtime));
        } finally {
          if (existsSync(legacy)) unlinkSync(legacy);
        }
      }
      const definers = (
        await runtime.query(
          "SELECT n.nspname,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.prosecdef AND has_function_privilege(current_user,p.oid,'EXECUTE') ORDER BY n.nspname,p.proname",
        )
      ).rows;
      assert(
        expectCount === 5
          ? definers.length === 0
          : equal(definers, [
              { nspname: 'hf_security', proname: 'find_login_user_id' },
            ]),
        'Unexpected executable definer',
      );
      data.runtime = {
        ...who,
        securityVersion: expectCount,
        verified: true,
        executableDefiners: definers,
      };
      await runtime.query('ROLLBACK');
    } finally {
      await runtime.end();
    }
  }
  const fixture = parse(readFileSync('.env.test-fixture'));
  const deniedUrl = new URL(fixture.TEST_DATABASE_FIXTURE_URL);
  assert(
    deniedUrl.hostname === '127.0.0.1' &&
      deniedUrl.port === '5434' &&
      deniedUrl.pathname === '/hanoflow_test' &&
      deniedUrl.username === 'hanoflow_test_fixture',
    'Fixture URL guard',
  );
  deniedUrl.pathname = '/hanoflow';
  const denied = new pg.Client({
    connectionString: deniedUrl.toString(),
    connectionTimeoutMillis: 2000,
  });
  let refused = false;
  try {
    await denied.connect();
  } catch (e) {
    assert(
      e.code === '42501',
      'Unexpected fixture development connection error',
    );
    refused = true;
  } finally {
    await denied.end();
  }
  assert(refused, 'Fixture could connect to development');
  report.fixtureDevelopmentConnectionRefused = true;
  report.infrastructure = [];
  for (const [name, port] of [
    ['hanoflow-backend-postgres-1', '5434'],
    ['hanoflow-backend-redis-1', '6380'],
    ['hanoflow-redis-test-redis-test-1', '6381'],
  ]) {
    const get = (format) =>
      execFileSync('docker', ['inspect', '--format', format, name], {
        encoding: 'utf8',
      }).trim();
    const ports = JSON.parse(get('{{json .NetworkSettings.Ports}}'));
    const bindings = Object.values(ports).flat().filter(Boolean);
    assert(
      get('{{.State.Running}}') === 'true' &&
        get('{{.State.Health.Status}}') === 'healthy' &&
        bindings.length === 1 &&
        bindings[0].HostIp === '127.0.0.1' &&
        bindings[0].HostPort === port,
      'Infrastructure health/binding mismatch',
    );
    const mounts = JSON.parse(get('{{json .Mounts}}')).map((m) => ({
      type: m.Type,
      name: m.Name,
      destination: m.Destination,
      rw: m.RW,
    }));
    report.infrastructure.push({
      name,
      id: get('{{.Id}}'),
      image: get('{{.Config.Image}}'),
      startedAt: get('{{.State.StartedAt}}'),
      healthy: true,
      ports,
      mounts,
    });
  }
  const marked = parse(readFileSync('.env.redis-test'));
  assert(
    marked.TEST_REDIS_URL === 'redis://127.0.0.1:6381/0',
    'Redis test target guard',
  );
  for (const port of [6380, 6381]) {
    const r = new Redis('redis://127.0.0.1:' + port + '/0', {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      connectTimeout: 2000,
      commandTimeout: 1000,
      retryStrategy: () => null,
    });
    r.on('error', () => undefined);
    try {
      await r.connect();
      assert((await r.ping()) === 'PONG', 'Redis PING failed');
      if (port === 6381)
        assert(
          (await r.get('hanoflow:test-instance')) ===
            'hanoflow-redis-test:' + marked.TEST_REDIS_INSTANCE_ID,
          'Redis test marker mismatch',
        );
    } finally {
      r.disconnect();
    }
  }
  if (!before) {
    const pre = JSON.parse(
      readFileSync('docs/development/TASK-2.7-PRE-DEVELOPMENT.json'),
    );
    for (const service of report.infrastructure) {
      const old = pre.infrastructure.find((s) => s.name === service.name);
      assert(
        old &&
          old.id === service.id &&
          equal(old.mounts, service.mounts) &&
          equal(old.ports, service.ports),
        'Infrastructure identity/storage changed',
      );
      if (service.name !== 'hanoflow-redis-test-redis-test-1')
        assert(
          old.startedAt === service.startedAt,
          'Development service restarted unexpectedly',
        );
    }
  }
  report.accepted = true;
  report.phase = before ? 'before-development-migration' : 'final';
  report.sixthMigrationSha256 = createHash('sha256')
    .update(readFileSync('prisma/migrations/' + sixth + '/migration.sql'))
    .digest('hex');
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
  console.log(
    JSON.stringify({
      verified: true,
      phase: report.phase,
      databases: report.databases.map((d) => ({
        database: d.database,
        migrations: d.migrations.filter((m) => !m.rolled_back_at).length,
        originalRecordsPreserved: true,
        runtimeVerified: true,
      })),
      infrastructureHealthy: true,
      fixtureDevelopmentConnectionRefused: true,
    }),
  );
} catch (error) {
  console.error(
    JSON.stringify({
      event: 'authentication_security_verification_failed',
      reason: error.safeReason ?? 'SAFEGUARD',
    }),
  );
  process.exitCode = 1;
}
