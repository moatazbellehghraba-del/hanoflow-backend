import 'reflect-metadata';
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { emitKeypressEvents } from 'node:readline';
import { parse } from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { PrismaPg } from '@prisma/adapter-pg';
import { Redis } from 'ioredis';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { IdentityModule } from '../dist/modules/identity/identity.module.js';
import { PasswordHasher } from '../dist/modules/identity/passwords/password-hasher.service.js';

const manifestPath = '.env.auth-fixture-manifest.json';
const action = process.argv[2];
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail = (code) => {
  throw Object.assign(new Error('Controlled fixture operation refused'), {
    safeCode: code,
  });
};
function target(raw, name, user) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    fail('TARGET_GUARD');
  }
  if (
    u.hostname !== '127.0.0.1' ||
    u.port !== '5434' ||
    u.pathname !== '/' + name ||
    u.username !== user ||
    !['postgres:', 'postgresql:'].includes(u.protocol)
  )
    fail('TARGET_GUARD');
  return u;
}
async function passwordInput() {
  if (!process.stdin.isTTY) {
    const chunks = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += bytes.length;
      if (size > 1026) fail('PASSWORD_INPUT_BOUNDS');
      chunks.push(bytes);
    }
    let value;
    try {
      value = new TextDecoder('utf-8', { fatal: true }).decode(
        Buffer.concat(chunks),
      );
    } catch {
      fail('PASSWORD_INPUT_ENCODING');
    }
    value = value.replace(/\r?\n$/, '');
    if (
      !value ||
      value.includes('\n') ||
      value.includes('\r') ||
      Buffer.byteLength(value) > 1024
    )
      fail('PASSWORD_INPUT_BOUNDS');
    return value;
  }
  process.stdout.write('Temporary test password (hidden): ');
  emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise((resolve, reject) => {
    let value = '';
    const finish = (error) => {
      process.stdin.off('keypress', key);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const key = (str, pressed) => {
      if (pressed?.ctrl && pressed.name === 'c')
        return finish(
          Object.assign(new Error('Cancelled'), {
            safeCode: 'INPUT_CANCELLED',
          }),
        );
      if (pressed?.name === 'return') return finish();
      if (pressed?.name === 'backspace') {
        value = Array.from(value).slice(0, -1).join('');
        return;
      }
      if (pressed?.ctrl || pressed?.meta || pressed?.name === 'escape') return;
      if (str) {
        value += str;
        if (Buffer.byteLength(value) > 1024)
          finish(
            Object.assign(new Error('Too long'), {
              safeCode: 'PASSWORD_INPUT_BOUNDS',
            }),
          );
      }
    };
    process.stdin.on('keypress', key);
  });
}
function manifest() {
  const m = JSON.parse(readFileSync(manifestPath));
  if (
    !uuid.test(m.run) ||
    !Array.isArray(m.accounts) ||
    m.accounts.length !== 2
  )
    fail('MANIFEST_GUARD');
  const ids = [];
  for (const [index, a] of m.accounts.entries()) {
    for (const key of ['userId', 'tenantId', 'membershipId', 'roleId']) {
      if (!uuid.test(a[key])) fail('MANIFEST_GUARD');
      ids.push(a[key]);
    }
    if (
      a.email !== `manual-${m.run}-${index}@example.test` ||
      a.slug !== `auth-manual-${a.tenantId}`
    )
      fail('MANIFEST_GUARD');
  }
  if (new Set(ids).size !== ids.length) fail('MANIFEST_GUARD');
  return m;
}
async function redisCleanup(run) {
  const v = parse(readFileSync('.env.redis-test'));
  if (
    v.TEST_REDIS_URL !== 'redis://127.0.0.1:6381/0' ||
    !uuid.test(v.TEST_REDIS_INSTANCE_ID)
  )
    fail('REDIS_TARGET_GUARD');
  const client = new Redis(v.TEST_REDIS_URL, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    commandTimeout: 1000,
    connectTimeout: 2000,
    retryStrategy: () => null,
  });
  client.on('error', () => undefined);
  try {
    await client.connect();
    if (
      (await client.get('hanoflow:test-instance')) !==
      'hanoflow-redis-test:' + v.TEST_REDIS_INSTANCE_ID
    )
      fail('REDIS_MARKER_GUARD');
    const prefix = 'hanoflow-auth-manual-' + run + ':auth:v1:{auth}:';
    let cursor = '0',
      pages = 0;
    do {
      if (++pages > 10000) fail('CLEANUP_SCAN_BOUND');
      const page = await client.scan(
        cursor,
        'MATCH',
        prefix + '*',
        'COUNT',
        100,
      );
      cursor = page[0];
      if (page[1].some((k) => !k.startsWith(prefix)))
        fail('CLEANUP_PREFIX_GUARD');
      if (page[1].length) await client.del(...page[1]);
    } while (cursor !== '0');
  } finally {
    client.disconnect();
  }
}
let client, identity;
try {
  if (!['create', 'cleanup'].includes(action) || process.argv.length !== 3)
    fail('USAGE_CREATE_OR_CLEANUP_ONLY');
  execFileSync('git', ['check-ignore', '--quiet', '--', manifestPath], {
    stdio: 'ignore',
  });
  const runtime = parse(readFileSync('.env.test-runtime'));
  target(runtime.DATABASE_URL, 'hanoflow', 'hanoflow_runtime');
  target(runtime.TEST_DATABASE_URL, 'hanoflow_test', 'hanoflow_runtime');
  const raw = parse(
    readFileSync('.env.test-fixture'),
  ).TEST_DATABASE_FIXTURE_URL;
  target(raw, 'hanoflow_test', 'hanoflow_test_fixture');
  client = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: raw,
      max: 1,
      connectionTimeoutMillis: 2000,
      statement_timeout: 2000,
      query_timeout: 3000,
    }),
    log: [],
  });
  const rows =
    await client.$queryRaw`SELECT current_database()='hanoflow_test' AND current_user='hanoflow_test_fixture' AND session_user=current_user AND NOT r.rolsuper AND NOT r.rolbypassrls AND NOT has_database_privilege(current_user,'hanoflow','CONNECT') AND NOT EXISTS (SELECT 1 FROM pg_roles p WHERE p.oid<>r.oid AND (pg_has_role(r.oid,p.oid,'SET') OR pg_has_role(r.oid,p.oid,'USAGE'))) AS safe FROM pg_roles r WHERE r.rolname=current_user`;
  if (rows[0]?.safe !== true) fail('FIXTURE_IDENTITY_GUARD');
  const history =
    await client.$queryRaw`SELECT migration_name,checksum,finished_at,rolled_back_at FROM public."_prisma_migrations"`;
  const active = history.filter((row) => row.rolled_back_at === null);
  if (
    active.length !== 8 ||
    !active.some(
      (row) =>
        row.migration_name === '20261205120000_self_service_company_creation',
    ) ||
    !active.some(
      (row) =>
        row.migration_name === '20261202140000_tenant_invitation_foundation',
    ) ||
    active.some(
      (row) =>
        !row.finished_at ||
        !/^\d{14}_[a-z_]+$/.test(row.migration_name) ||
        row.checksum !==
          createHash('sha256')
            .update(
              readFileSync(
                'prisma/migrations/' + row.migration_name + '/migration.sql',
              ),
            )
            .digest('hex'),
    )
  )
    fail('MIGRATION_CHECKSUM_GUARD');
  if (action === 'create') {
    if (existsSync(manifestPath)) fail('EXISTING_MANIFEST_PRESERVED');
    identity = await NestFactory.createApplicationContext(IdentityModule, {
      logger: false,
    });
    let secret = await passwordInput();
    const hashes = [];
    for (let i = 0; i < 2; i++)
      hashes.push(await identity.get(PasswordHasher).hash(secret));
    secret = '';
    const run = randomUUID();
    const m = {
      run,
      createdAt: new Date().toISOString(),
      accounts: Array.from({ length: 2 }, (_, i) => {
        const tenantId = randomUUID();
        return {
          userId: randomUUID(),
          tenantId,
          membershipId: randomUUID(),
          roleId: randomUUID(),
          email: `manual-${run}-${i}@example.test`,
          slug: 'auth-manual-' + tenantId,
        };
      }),
    };
    // Persist ownership intent before the atomic insert. Interrupted creation can
    // be safely retried through cleanup without untracked committed accounts.
    writeFileSync(manifestPath, JSON.stringify(m, null, 2) + '\n', {
      flag: 'wx',
      mode: 0o600,
    });
    await client.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET LOCAL lock_timeout='750ms'`;
        const permissions = await tx.permission.findMany({
          select: { code: true },
        });
        for (const [i, a] of m.accounts.entries()) {
          await tx.user.create({
            data: {
              id: a.userId,
              email: a.email,
              canonicalEmail: a.email,
              status: 'ACTIVE',
              emailVerifiedAt: new Date(),
            },
          });
          await tx.passwordCredential.create({
            data: { userId: a.userId, passwordHash: hashes[i] },
          });
          await tx.tenant.create({
            data: {
              id: a.tenantId,
              name: 'Temporary manual authentication fixture',
              slug: a.slug,
              status: 'ACTIVE',
            },
          });
          await tx.membership.create({
            data: {
              id: a.membershipId,
              tenantId: a.tenantId,
              userId: a.userId,
            },
          });
          await tx.role.create({
            data: {
              id: a.roleId,
              tenantId: a.tenantId,
              code: 'OWNER',
              name: 'OWNER',
            },
          });
          await tx.rolePermission.createMany({
            data: permissions.map((p) => ({
              tenantId: a.tenantId,
              roleId: a.roleId,
              permissionCode: p.code,
            })),
          });
          await tx.membershipRole.create({
            data: {
              tenantId: a.tenantId,
              membershipId: a.membershipId,
              roleId: a.roleId,
            },
          });
        }
      },
      { maxWait: 1000, timeout: 5000 },
    );
    console.log(
      JSON.stringify({
        created: true,
        manifest: manifestPath,
        accounts: m.accounts.map((a) => ({
          email: a.email,
          tenantId: a.tenantId,
        })),
      }),
    );
  } else {
    const m = manifest(),
      users = m.accounts.map((a) => a.userId),
      tenants = m.accounts.map((a) => a.tenantId);
    await client.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET LOCAL lock_timeout='750ms'`;
        for (const a of m.accounts) {
          const u = await tx.user.findUnique({
            where: { id: a.userId },
            select: { canonicalEmail: true },
          });
          const t = await tx.tenant.findUnique({
            where: { id: a.tenantId },
            select: { slug: true },
          });
          if ((u && u.canonicalEmail !== a.email) || (t && t.slug !== a.slug))
            fail('OWNERSHIP_MARKER_MISMATCH');
        }
        const sessions = await tx.session.findMany({
            where: { userId: { in: users } },
            select: { id: true },
          }),
          ids = sessions.map((s) => s.id);
        await tx.auditEvent.deleteMany({
          where: {
            OR: [
              { actorUserId: { in: users } },
              { targetId: { in: [...users, ...tenants, ...ids] } },
            ],
          },
        });
        await tx.refreshToken.deleteMany({ where: { sessionId: { in: ids } } });
        await tx.accessToken.deleteMany({ where: { sessionId: { in: ids } } });
        await tx.session.deleteMany({ where: { id: { in: ids } } });
        await tx.membershipRole.deleteMany({
          where: { tenantId: { in: tenants } },
        });
        await tx.rolePermission.deleteMany({
          where: { tenantId: { in: tenants } },
        });
        await tx.role.deleteMany({
          where: { id: { in: m.accounts.map((a) => a.roleId) } },
        });
        await tx.membership.deleteMany({
          where: { id: { in: m.accounts.map((a) => a.membershipId) } },
        });
        await tx.tenant.deleteMany({ where: { id: { in: tenants } } });
        await tx.passwordCredential.deleteMany({
          where: { userId: { in: users } },
        });
        await tx.user.deleteMany({ where: { id: { in: users } } });
      },
      { maxWait: 1000, timeout: 5000 },
    );
    await redisCleanup(m.run);
    unlinkSync(manifestPath);
    console.log(JSON.stringify({ cleaned: true, onlyManifestOwnedIds: true }));
  }
} catch (error) {
  console.error(
    JSON.stringify({
      code:
        typeof error.safeCode === 'string'
          ? error.safeCode
          : 'FIXTURE_OPERATION_FAILED',
      manifestPreserved: existsSync(manifestPath),
    }),
  );
  process.exitCode = 1;
} finally {
  if (client) await client.$disconnect();
  if (identity) await identity.close();
}
