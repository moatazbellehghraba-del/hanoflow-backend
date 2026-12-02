import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import pg from 'pg';

// Only these reviewed, pre-RLS migrations may ever run as the CI database owner.
const historical = {
  '20261126190000_core_identity':
    '2c83680416255de3c430b30238525fc9b02b4dfedf96006e245cec3ccfb93bda',
  '20261126200000_password_credential':
    'e431694c00462c397cb225ea0f585b67e1ff751e0c551ad6f6facc40b32e4c9c',
  '20261126210000_sessions_and_tokens':
    'e28edb10b7357897b13b13fff79af431cc3fb899d28a7d39551c89b54968a233',
  '20261126220000_rbac_tenant_context':
    'e05e79a1ebda21adffce1e489fa2e5a1ec0f58c10f60647725c93be0283a72bc',
};
const credentialFiles = [
  '.env',
  '.env.runtime',
  '.env.migrations',
  '.env.test-runtime',
  '.env.test-migrations',
  '.env.test-fixture',
];

async function requireFreshTarget(client, database) {
  const { rows } = await client.query(
    `SELECT current_database() = $1 AND current_user = 'hanoflow'
       AND session_user = current_user
       AND pg_get_userbyid(d.datdba) = current_user
       AND NOT EXISTS (SELECT FROM pg_roles WHERE rolname !~ '^pg_' AND rolname <> current_user)
       AND NOT EXISTS (SELECT FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname NOT IN ('information_schema','public'))
       AND EXISTS (SELECT FROM pg_namespace WHERE nspname='public' AND nspowner='pg_database_owner'::regrole)
       AND NOT EXISTS (SELECT FROM pg_depend WHERE refclassid='pg_namespace'::regclass AND refobjid='public'::regnamespace)
       AND NOT EXISTS (SELECT FROM pg_extension WHERE extname <> 'plpgsql')
       AND NOT EXISTS (SELECT FROM pg_event_trigger)
       AS fresh FROM pg_database d WHERE d.datname=current_database()`,
    [database],
  );
  if (rows[0]?.fresh !== true)
    throw new Error(
      `CI bootstrap requires a fresh ${database} database and cluster roles`,
    );
}

function deployHistorical(urls) {
  const directory = mkdtempSync(resolve('.env.ci-bootstrap-'));
  try {
    const migrations = join(directory, 'migrations');
    mkdirSync(migrations);
    copyFileSync(
      'prisma/migrations/migration_lock.toml',
      join(migrations, 'migration_lock.toml'),
    );
    for (const [name, checksum] of Object.entries(historical)) {
      const sql = readFileSync(
        join('prisma/migrations', name, 'migration.sql'),
      );
      if (createHash('sha256').update(sql).digest('hex') !== checksum)
        throw new Error(`CI bootstrap checksum mismatch for ${name}`);
      mkdirSync(join(migrations, name));
      writeFileSync(join(migrations, name, 'migration.sql'), sql, {
        flag: 'wx',
      });
    }
    const config = join(directory, 'prisma.config.mjs');
    writeFileSync(
      config,
      `export default {
      schema: '../prisma/schema.prisma',
      migrations: { path: './migrations' },
      datasource: { url: process.env.DATABASE_MIGRATION_URL }
    };\n`,
      { flag: 'wx' },
    );
    for (const url of urls) {
      try {
        execFileSync(
          process.execPath,
          [
            resolve('node_modules/prisma/build/index.js'),
            'migrate',
            'deploy',
            '--config',
            config,
          ],
          {
            env: { ...process.env, DATABASE_MIGRATION_URL: url.href },
            stdio: 'ignore',
            timeout: 120_000,
          },
        );
      } catch {
        throw new Error(
          `Historical Prisma deployment failed on ${url.pathname.slice(1)}; inspect its migration history`,
        );
      }
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

async function prepare() {
  if (process.env.CI !== 'true' || !process.env.HF_CI_DB_PASSWORD)
    throw new Error('CI-only provisioning');
  for (const file of credentialFiles) {
    if (existsSync(file))
      throw new Error(`CI bootstrap refuses existing ${file}`);
    execFileSync('git', ['check-ignore', '--quiet', '--', file]);
  }
  const dev = new URL('postgresql://hanoflow@127.0.0.1:5434/hanoflow');
  dev.password = process.env.HF_CI_DB_PASSWORD;
  delete process.env.HF_CI_DB_PASSWORD;
  const test = new URL(dev);
  test.pathname = '/hanoflow_test';
  const connect = (url) =>
    new pg.Client({
      connectionString: url.href,
      connectionTimeoutMillis: 2000,
      statement_timeout: 2000,
    });
  const admin = connect(dev);
  try {
    await admin.connect();
    // Serialize provisioning across CI workspaces using this same database.
    const lock = await admin.query(
      "SELECT pg_try_advisory_lock(hashtext('hanoflow-ci-prepare')) AS acquired",
    );
    if (!lock.rows[0].acquired) throw new Error('CI bootstrap already running');
    await requireFreshTarget(admin, 'hanoflow');
    const testAdmin = connect(test);
    try {
      await testAdmin.connect();
      await requireFreshTarget(testAdmin, 'hanoflow_test');
    } finally {
      await testAdmin.end();
    }

    // Exclusive creation leaves a partial run closed to automatic re-entry.
    writeFileSync(
      '.env',
      `DATABASE_URL=${dev.href}\nTEST_DATABASE_URL=${test.href}\n`,
      {
        flag: 'wx',
        mode: 0o600,
      },
    );
    deployHistorical([dev, test]);
    await admin.query('REVOKE CONNECT ON DATABASE hanoflow FROM PUBLIC');
    // The existing four-migration path checks both ledgers and all seed counts
    // before creating roles or transferring ownership of the test objects.
    execFileSync(
      process.execPath,
      ['scripts/database-security.mjs', 'prepare-test'],
      {
        stdio: 'inherit',
        env: { ...process.env, HANOFLOW_EMPTY_CI_DATABASES: '' },
      },
    );
  } finally {
    await admin.end();
  }
}

prepare().catch((error) => {
  // pg and child process errors may include configuration. Only emit our own
  // stage diagnostics, never a URL, password, or child output.
  const message =
    /^(CI bootstrap|CI-only provisioning|Historical Prisma deployment)/.test(
      error.message,
    )
      ? error.message
      : 'CI security preparation failed';
  console.error(message);
  process.exitCode = 1;
});
