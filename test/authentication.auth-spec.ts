import 'reflect-metadata';
import { jest } from '@jest/globals';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { writeFileSync } from 'node:fs';
import { Controller, Get, Module, Logger } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  Field,
  ObjectType,
  Query,
  ResolveField,
  Resolver,
  Mutation,
} from '@nestjs/graphql';
import { Redis } from 'ioredis';
import request from 'supertest';
import { Server } from 'node:http';
import { AppModule } from '../src/app.module.js';
import { setupApplication } from '../src/config/setup-application.js';
import { validateEnvironment } from '../src/config/environment.js';
import {
  AuthRateService,
  AuthRateDenied,
  AUTH_RATE_SCRIPT,
} from '../src/infrastructure/redis/auth-rate.service.js';
import { PasswordHasher } from '../src/modules/identity/passwords/password-hasher.service.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { createFixtureClient } from './helpers/database-fixture.js';
import { getTestDatabaseUrl } from './helpers/database-target.js';
import {
  getRedisTestTarget,
  verifyRedisTestIdentity,
} from './helpers/redis-target.js';

@Controller('guard-probe')
class GuardProbeController {
  @Get() probe() {
    return { ok: true };
  }
}
@ObjectType()
class NestedAuthProbe {
  @Field(() => String) value!: string;
}
@Resolver(() => NestedAuthProbe)
class NestedAuthResolver {
  @Query(() => NestedAuthProbe) nestedAuthProbe() {
    return { value: 'safe' };
  }
  @ResolveField(() => String) value() {
    return 'safe';
  }
  @Mutation(() => Boolean) authTestMutation() {
    return true;
  }
}
@Module({
  imports: [AppModule],
  controllers: [GuardProbeController],
  providers: [NestedAuthResolver],
})
class AuthTestModule {}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Unexpected response shape');
  return Object.fromEntries(Object.entries(value));
}
function issued(value: unknown) {
  const body = record(value);
  if (
    typeof body.accessToken !== 'string' ||
    typeof body.refreshToken !== 'string' ||
    typeof body.sessionId !== 'string'
  )
    throw new Error('Expected issued native credentials');
  return {
    access: body.accessToken,
    refresh: body.refreshToken,
    id: body.sessionId,
  };
}
function cookieHeader(value: unknown): string {
  if (
    !Array.isArray(value) ||
    !value.every((v: unknown) => typeof v === 'string')
  )
    throw new Error('Expected credential cookies');
  return value.map((v: string) => v.split(';')[0]).join('; ');
}
const isHttpServer = (value: unknown): value is Server =>
  value instanceof Server;
const native = { Host: 'localhost:3000', 'X-HanoFlow-Client': 'native' };
const browser = {
  Host: 'localhost:3000',
  'X-HanoFlow-Client': 'browser',
  Origin: 'http://localhost:5173',
  'X-HanoFlow-CSRF': '1',
};

describe('Authentication with actual restricted PostgreSQL and marked isolated Redis', () => {
  const target = getRedisTestTarget(process.env),
    prefix = process.env.QUEUE_PREFIX ?? '';
  const admin = new Redis(target.url, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    commandTimeout: 1000,
    connectTimeout: 2000,
    retryStrategy: (n) => Math.min(n * 100, 500),
  });
  admin.on('error', () => undefined);
  const password = randomBytes(24).toString('base64url');
  const users: string[] = [];
  const tenant = randomUUID(),
    foreignTenant = randomUUID(),
    member = randomUUID(),
    role = randomUUID();
  let fixture: PrismaClient,
    app: INestApplication,
    second: INestApplication | undefined,
    server: Server,
    hash: string;
  let user: string,
    other: string,
    email: string,
    otherEmail: string,
    containerId: string | undefined;
  const measurements: { label: string; ms: number }[] = [];
  async function cleanupKeys() {
    if (!prefix.startsWith('hanoflow-auth-') || prefix.length > 64)
      throw new Error('Unsafe auth cleanup prefix');
    let cursor = '0';
    do {
      const page = await admin.scan(
        cursor,
        'MATCH',
        prefix + ':auth:v1:{auth}:*',
        'COUNT',
        100,
      );
      cursor = page[0];
      if (page[1].some((key) => !key.startsWith(prefix + ':auth:v1:{auth}:')))
        throw new Error('Unrelated limiter key');
      if (page[1].length) await admin.del(...page[1]);
    } while (cursor !== '0');
  }
  async function application(listen: boolean) {
    const config = validateEnvironment({
      ...process.env,
      DATABASE_URL: getTestDatabaseUrl(process.env),
    });
    const module = await Test.createTestingModule({ imports: [AuthTestModule] })
      .overrideProvider(ConfigService)
      .useValue(new ConfigService(config))
      .compile();
    const created = module.createNestApplication({ logger: false });
    setupApplication(created);
    await created.init();
    if (listen) await created.listen(3000, '127.0.0.1');
    return created;
  }
  async function seed(
    status: 'ACTIVE' | 'SUSPENDED' = 'ACTIVE',
    verified = true,
    credential = true,
  ) {
    const id = randomUUID();
    users.push(id);
    const address = 'auth-' + id + '@example.test';
    await fixture.user.create({
      data: {
        id,
        email: address,
        canonicalEmail: address,
        status,
        emailVerifiedAt: verified ? new Date() : null,
      },
    });
    if (credential)
      await fixture.passwordCredential.create({
        data: { userId: id, passwordHash: hash },
      });
    return { id, email: address };
  }
  async function login(address = email, mode: 'native' | 'browser' = 'native') {
    const response = await request(server)
      .post('/api/v1/auth/login')
      .set(mode === 'native' ? native : browser)
      .send({ email: address, password });
    expect(response.status).toBe(200);
    return response;
  }
  const access = (raw: string) => ({
    ...native,
    Authorization: 'Bearer ' + raw,
  });
  async function lifecycle(action: 'inspect' | 'stop' | 'start') {
    const result = await promisify(execFile)(
      process.execPath,
      ['scripts/redis-test.mjs', action],
      {
        env: {
          ...process.env,
          ...(containerId ? { TEST_REDIS_CONTAINER_ID: containerId } : {}),
        },
        timeout: 40000,
      },
    );
    const value = record(JSON.parse(result.stdout));
    if (
      typeof value.containerId !== 'string' ||
      (containerId && containerId !== value.containerId)
    )
      throw new Error('Redis container identity changed');
    containerId = value.containerId;
  }
  beforeAll(async () => {
    await admin.connect();
    await verifyRedisTestIdentity(admin, target);
    await lifecycle('inspect');
    fixture = await createFixtureClient();
    app = await application(true);
    const actualServer: unknown = app.getHttpServer();
    if (!isHttpServer(actualServer)) throw new Error('Expected HTTP server');
    server = actualServer;
    await app.get(PrismaService).verifyIdentity();
    hash = await app.get(PasswordHasher).hash(password);
    const a = await seed(),
      b = await seed();
    user = a.id;
    email = a.email;
    other = b.id;
    otherEmail = b.email;
    await fixture.tenant.createMany({
      data: [
        {
          id: tenant,
          name: 'Owned authentication fixture',
          slug: 'auth-' + tenant,
          status: 'ACTIVE',
        },
        {
          id: foreignTenant,
          name: 'Other fixture',
          slug: 'auth-' + foreignTenant,
          status: 'ACTIVE',
        },
      ],
    });
    await fixture.membership.createMany({
      data: [
        { id: member, tenantId: tenant, userId: user },
        { tenantId: foreignTenant, userId: other },
      ],
    });
    await fixture.role.create({
      data: { id: role, tenantId: tenant, code: 'OWNER', name: 'OWNER' },
    });
    const permissions = await fixture.permission.findMany({
      select: { code: true },
    });
    await fixture.rolePermission.createMany({
      data: permissions.map((p) => ({
        tenantId: tenant,
        roleId: role,
        permissionCode: p.code,
      })),
    });
    await fixture.membershipRole.create({
      data: { tenantId: tenant, membershipId: member, roleId: role },
    });
  });
  beforeEach(async () => {
    await verifyRedisTestIdentity(admin, target);
    await cleanupKeys();
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });
  afterAll(async () => {
    try {
      if (containerId) await lifecycle('start');
      if (second) await second.close();
      if (app) await app.close();
      if (fixture) {
        const sessions = await fixture.session.findMany({
          where: { userId: { in: users } },
          select: { id: true },
        });
        const ids = sessions.map((s) => s.id);
        await fixture.auditEvent.deleteMany({
          where: {
            OR: [
              { actorUserId: { in: users } },
              { targetId: { in: [...users, ...ids, tenant, foreignTenant] } },
            ],
          },
        });
        await fixture.refreshToken.deleteMany({
          where: { sessionId: { in: ids } },
        });
        await fixture.accessToken.deleteMany({
          where: { sessionId: { in: ids } },
        });
        await fixture.session.deleteMany({ where: { id: { in: ids } } });
        await fixture.membershipRole.deleteMany({
          where: { tenantId: { in: [tenant, foreignTenant] } },
        });
        await fixture.rolePermission.deleteMany({
          where: { tenantId: tenant },
        });
        await fixture.role.deleteMany({ where: { id: role } });
        await fixture.membership.deleteMany({
          where: { tenantId: { in: [tenant, foreignTenant] } },
        });
        await fixture.tenant.deleteMany({
          where: { id: { in: [tenant, foreignTenant] } },
        });
        await fixture.passwordCredential.deleteMany({
          where: { userId: { in: users } },
        });
        await fixture.user.deleteMany({ where: { id: { in: users } } });
        await fixture.$disconnect();
      }
      if (admin.status === 'ready') await cleanupKeys();
      writeFileSync(
        'docs/development/TASK-2.7-AUTH-MEASUREMENTS.json',
        JSON.stringify(
          { date: new Date().toISOString(), measurements },
          null,
          2,
        ) + '\n',
      );
    } finally {
      admin.disconnect();
    }
  });
  it('preserves public REST and GraphQL health with actual dependency readiness', async () => {
    expect((await request(server).get('/api/v1/health')).status).toBe(200);
    expect((await request(server).get('/api/v1/health/ready')).status).toBe(
      200,
    );
    const result = await request(server)
      .post('/graphql')
      .send({ query: '{ health { status } }' });
    expect(record(record(result.body).data).health).toEqual({ status: 'ok' });
  });
  it('executes the canonical selector and snapshot through the actual application client', async () => {
    await app.get(AuthRateService).admit('login-ip-short', 'application-probe');
    await app.get(AuthRateService).admit('login-ip-short', 'application-probe');
    await app.get(PrismaService).$transaction(async (tx) => {
      const canonical = await tx.$queryRaw<
        Array<{ email: string }>
      >`SELECT lower(btrim(${email}::text,E' \\t\\n\\r\\f\\013') COLLATE "pg_unicode_fast") AS email`;
      expect(canonical[0]?.email === email).toBe(true);
      await tx.$queryRaw`SELECT set_config('app.access_path','auth_lookup',true),set_config('app.login_email',${email},true),set_config('app.login_user_id',${user},true),set_config('app.user_id',${user},true)`;
      const selected = await tx.$queryRaw<
        Array<{ id: string | null }>
      >`SELECT hf_security.find_login_user_id(${email}::text) id`;
      expect(selected[0]?.id === user).toBe(true);
      const snapshot = await tx.passwordCredential.findUnique({
        where: { userId: user },
        select: {
          userId: true,
          passwordHash: true,
          passwordChangedAt: true,
          updatedAt: true,
        },
      });
      expect(snapshot?.userId === user).toBe(true);
    });
  });
  it('issues identity-only native credentials, persists only digests and serves a safe current DTO', async () => {
    const response = await login();
    const tokens = issued(response.body);
    expect(/^hfa_[\w-]{43}$/.test(tokens.access)).toBe(true);
    expect(/^hfr_[\w-]{43}$/.test(tokens.refresh)).toBe(true);
    const saved = await fixture.session.findUniqueOrThrow({
      where: { id: tokens.id },
    });
    expect(saved.scope).toBe('IDENTITY');
    expect(saved.client).toBe('MOBILE');
    expect(saved.tenantId).toBeNull();
    const rows = await fixture.accessToken.findMany({
      where: { sessionId: tokens.id },
      select: { digest: true },
    });
    expect(
      rows.some((r) =>
        Buffer.from(r.digest).equals(
          createHash('sha256').update(tokens.access).digest(),
        ),
      ),
    ).toBe(true);
    const me = await request(server)
      .get('/api/v1/auth/me')
      .set(access(tokens.access));
    expect(me.status).toBe(200);
    expect(Object.keys(record(record(me.body).user)).sort()).toEqual([
      'emailVerified',
      'id',
      'status',
    ]);
    expect(me.headers['cache-control']).toBe('no-store');
    expect(me.headers.etag).toBeUndefined();
    expect(response.headers['set-cookie']).toBeUndefined();
    const conditional = await request(server)
      .get('/api/v1/auth/me')
      .set({
        ...access(tokens.access),
        'If-None-Match': '*',
        'If-Modified-Since': new Date().toUTCString(),
      });
    expect(conditional.status).toBe(200);
  });
  it('delivers browser credentials only as host-only HttpOnly Lax development cookies', async () => {
    const response = await login(email, 'browser');
    const header: unknown = response.headers['set-cookie'];
    const cookies = cookieHeader(header);
    expect(
      Array.isArray(header) &&
        header.every(
          (v: unknown) =>
            typeof v === 'string' &&
            v.includes('HttpOnly') &&
            v.includes('SameSite=Lax') &&
            v.includes('Path=/') &&
            !v.includes('Domain=') &&
            !v.includes('; Secure'),
        ),
    ).toBe(true);
    expect(
      'accessToken' in record(response.body) ||
        'refreshToken' in record(response.body),
    ).toBe(false);
    expect(
      (
        await request(server)
          .get('/api/v1/auth/me')
          .set({ ...browser, Cookie: cookies })
      ).status,
    ).toBe(200);
    const logout = await request(server)
      .post('/api/v1/auth/logout')
      .set({ ...browser, Cookie: cookies })
      .send({});
    expect(logout.status).toBe(204);
    const deleted: unknown = logout.headers['set-cookie'];
    expect(
      Array.isArray(deleted) &&
        deleted.every(
          (v: unknown) =>
            typeof v === 'string' &&
            v.includes('Expires=Thu, 01 Jan 1970') &&
            v.includes('HttpOnly') &&
            v.includes('SameSite=Lax'),
        ),
    ).toBe(true);
  });
  it('rejects browser-to-native bypass, conflicting transports and duplicate credential cookies', async () => {
    for (const extra of [
      { Origin: 'http://localhost:5173' },
      { 'Sec-Fetch-Site': 'same-origin' },
      { Cookie: 'unrelated=1' },
    ])
      expect(
        (
          await request(server)
            .post('/api/v1/auth/login')
            .set({ ...native, ...extra })
            .send({ email, password })
        ).status,
      ).toBe(400);
    const tokens = issued((await login()).body),
      b = await login(email, 'browser');
    const cookies = cookieHeader(b.headers['set-cookie']);
    expect(
      (
        await request(server)
          .get('/api/v1/auth/me')
          .set({ ...access(tokens.access), Cookie: cookies })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(server)
          .get('/api/v1/auth/me')
          .set({ ...browser, Cookie: cookies + '; ' + cookies })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(server)
          .get('/api/v1/auth/me')
          .set({ ...browser, Cookie: 'hf_dev_access=' + tokens.access })
      ).status,
    ).toBe(401);
  });
  it('requires exact Origin, JSON bodies and CSRF proof on browser mutations and enforces CORS', async () => {
    for (const headers of [
      { ...browser, Origin: 'null' },
      { ...browser, Origin: 'http://localhost:9999' },
      { ...browser, 'X-HanoFlow-CSRF': '0' },
    ])
      expect(
        (
          await request(server)
            .post('/api/v1/auth/login')
            .set(headers)
            .send({ email, password })
        ).status,
      ).toBe(403);
    expect(
      (
        await request(server)
          .post('/api/v1/auth/login')
          .set(browser)
          .type('form')
          .send({ email, password })
      ).status,
    ).toBe(403);
    const yes = await request(server).options('/api/v1/auth/login').set({
      Origin: 'http://localhost:5173',
      'Access-Control-Request-Method': 'POST',
    });
    expect(yes.headers['access-control-allow-origin']).toBe(
      'http://localhost:5173',
    );
    const no = await request(server).options('/api/v1/auth/login').set({
      Origin: 'https://unapproved.example',
      'Access-Control-Request-Method': 'POST',
    });
    expect(no.headers['access-control-allow-origin']).toBeUndefined();
  });
  it('rotates refresh credentials and durably revokes the family on concurrent consumed replay', async () => {
    const initial = issued((await login()).body);
    const results = await Promise.all(
      [0, 1].map(() =>
        request(server)
          .post('/api/v1/auth/refresh')
          .set(native)
          .send({ refreshToken: initial.refresh }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
    expect(
      (await fixture.session.findUniqueOrThrow({ where: { id: initial.id } }))
        .revocationReason,
    ).toBe('REFRESH_REPLAY');
    expect(
      results.find((r) => r.status === 401)?.headers['set-cookie'],
    ).toBeUndefined();
  });
  it('preserves idle/absolute expiry during selection, clips tokens and applies expected-context checks before consumption', async () => {
    const initial = issued((await login()).body);
    const idle = new Date(Date.now() + 60000);
    await fixture.session.update({
      where: { id: initial.id },
      data: { idleExpiresAt: idle },
    });
    const before = await fixture.session.findUniqueOrThrow({
      where: { id: initial.id },
    });
    const headers = {
      ...access(initial.access),
      'X-HanoFlow-Expected-Tenant': 'identity',
      'X-HanoFlow-Context-Version': '999',
    };
    const mismatch = await request(server)
      .post('/api/v1/auth/select-tenant')
      .set(headers)
      .send({ tenantId: tenant, refreshToken: initial.refresh });
    expect(mismatch.status).toBe(409);
    expect(
      (
        await fixture.refreshToken.findFirstOrThrow({
          where: { sessionId: initial.id },
        })
      ).consumedAt,
    ).toBeNull();
    const selected = await request(server)
      .post('/api/v1/auth/select-tenant')
      .set({ ...headers, 'X-HanoFlow-Context-Version': '1' })
      .send({ tenantId: tenant, refreshToken: initial.refresh });
    expect(selected.status).toBe(200);
    const current = issued(selected.body);
    const after = await fixture.session.findUniqueOrThrow({
      where: { id: initial.id },
    });
    expect(after.idleExpiresAt.getTime()).toBe(idle.getTime());
    expect(after.absoluteExpiresAt.getTime()).toBe(
      before.absoluteExpiresAt.getTime(),
    );
    expect(after.contextVersion).toBe(2);
    expect(
      new Date(String(record(selected.body).accessExpiresAt)).getTime() <=
        idle.getTime(),
    ).toBe(true);
    const me = await request(server)
      .get('/api/v1/auth/me')
      .set(access(current.access));
    expect(me.status).toBe(200);
    expect(record(record(me.body).selectedTenant).id).toBe(tenant);
    expect(
      (await request(server).get('/api/v1/auth/me').set(access(initial.access)))
        .status,
    ).toBe(401);
    const replay = await request(server)
      .post('/api/v1/auth/select-tenant')
      .set(headers)
      .send({ tenantId: tenant, refreshToken: initial.refresh });
    expect(replay.status).toBe(401);
    expect(
      (await fixture.session.findUniqueOrThrow({ where: { id: initial.id } }))
        .revocationReason,
    ).toBe('REFRESH_REPLAY');
  });
  it('restricts session listing/revocation to the owner and permits protective refresh-only logout', async () => {
    const a = issued((await login()).body),
      b = issued((await login()).body),
      foreign = issued((await login(otherEmail)).body);
    const list = await request(server)
      .get('/api/v1/auth/sessions')
      .set(access(a.access));
    const rows: unknown = list.body;
    expect(
      Array.isArray(rows) &&
        rows.every((r: unknown) => record(r).id !== foreign.id),
    ).toBe(true);
    expect(
      (
        await request(server)
          .delete('/api/v1/auth/sessions/' + foreign.id)
          .set(access(a.access))
          .send({})
      ).status,
    ).toBe(404);
    expect(
      (
        await request(server)
          .delete('/api/v1/auth/sessions/' + b.id)
          .set(access(a.access))
          .send({})
      ).status,
    ).toBe(204);
    expect(
      (
        await request(server)
          .post('/api/v1/auth/logout')
          .set(access(a.access))
          .send({ refreshToken: foreign.refresh })
      ).status,
    ).toBe(401);
    expect(
      (
        await request(server)
          .post('/api/v1/auth/logout')
          .set(native)
          .send({ refreshToken: a.refresh })
      ).status,
    ).toBe(204);
    expect(
      (await fixture.session.findUniqueOrThrow({ where: { id: a.id } }))
        .revocationReason,
    ).toBe('EXPLICIT');
    expect(
      (await fixture.session.findUniqueOrThrow({ where: { id: foreign.id } }))
        .revokedAt,
    ).toBeNull();
  });
  it('shares REST/GraphQL identity and denies mixed public/protected GraphQL and undeclared REST handlers by default', async () => {
    expect((await request(server).get('/api/v1/guard-probe')).status).toBe(401);
    const tokens = issued((await login()).body);
    expect(
      (
        await request(server)
          .get('/api/v1/guard-probe')
          .set(access(tokens.access))
      ).status,
    ).toBe(200);
    const result = await request(server)
      .post('/graphql')
      .set(access(tokens.access))
      .send({
        query:
          '{ health { status } me { user { id emailVerified } session { scope } } myMemberships { id } }',
      });
    expect(record(result.body).errors).toBeUndefined();
    expect(record(record(record(record(result.body).data).me).user).id).toBe(
      user,
    );
    const mixed = await request(server)
      .post('/graphql')
      .set(native)
      .send({ query: '{ health { status } me { user { id } } }' });
    const body = record(mixed.body);
    expect(record(body.data).health).toEqual({ status: 'ok' });
    expect(
      Array.isArray(body.errors) &&
        body.errors.some(
          (e: unknown) =>
            record(record(e).extensions).code === 'UNAUTHENTICATED',
        ),
    ).toBe(true);
  });
  it('canonicalizes Unicode and the exact approved ASCII trim characters before indexed selection', async () => {
    const id = randomUUID();
    users.push(id);
    const address = 'δοκιμή😀-' + id + '@example.test';
    await fixture.user.create({
      data: {
        id,
        email: address,
        canonicalEmail: address,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    await fixture.passwordCredential.create({
      data: { userId: id, passwordHash: hash },
    });
    const result = await login(
      ' \t\n\r\f\v' + address.toUpperCase() + ' \t\n\r\f\v',
    );
    const session = await fixture.session.findUniqueOrThrow({
      where: { id: issued(result.body).id },
    });
    expect(session.userId).toBe(id);
  });
  it('uses a valid current refresh proof for logout with expired matching access and rejects mixed contexts', async () => {
    const initial = issued((await login()).body),
      at = new Date();
    await fixture.accessToken.updateMany({
      where: { sessionId: initial.id },
      data: {
        createdAt: new Date(at.getTime() - 2000),
        expiresAt: new Date(at.getTime() - 1000),
      },
    });
    expect(
      (
        await request(server)
          .post('/api/v1/auth/logout')
          .set(access(initial.access))
          .send({ refreshToken: initial.refresh })
      ).status,
    ).toBe(204);
    expect(
      (await fixture.session.findUniqueOrThrow({ where: { id: initial.id } }))
        .revocationReason,
    ).toBe('EXPLICIT');
    const secondPair = issued((await login()).body);
    const selected = await request(server)
      .post('/api/v1/auth/select-tenant')
      .set({
        ...access(secondPair.access),
        'X-HanoFlow-Expected-Tenant': 'identity',
        'X-HanoFlow-Context-Version': '1',
      })
      .send({ tenantId: tenant, refreshToken: secondPair.refresh });
    expect(selected.status).toBe(200);
    const current = issued(selected.body);
    expect(
      (
        await request(server)
          .post('/api/v1/auth/logout')
          .set(access(current.access))
          .send({ refreshToken: secondPair.refresh })
      ).status,
    ).toBe(401);
    expect(
      (await request(server).get('/api/v1/auth/me').set(access(current.access)))
        .status,
    ).toBe(200);
  });
  it('does not clear newer browser cookies when an old consumed refresh is processed', async () => {
    const initial = cookieHeader(
      (await login(email, 'browser')).headers['set-cookie'],
    );
    const rotated = await request(server)
      .post('/api/v1/auth/refresh')
      .set({ ...browser, Cookie: initial })
      .send({});
    expect(rotated.status).toBe(200);
    const current = cookieHeader(rotated.headers['set-cookie']);
    const replay = await request(server)
      .post('/api/v1/auth/refresh')
      .set({ ...browser, Cookie: initial })
      .send({});
    expect(replay.status).toBe(401);
    expect(replay.headers['set-cookie']).toBeUndefined();
    expect(
      (
        await request(server)
          .get('/api/v1/auth/me')
          .set({ ...browser, Cookie: current })
      ).status,
    ).toBe(401);
  });
  it('guards nested resolvers and applies browser CSRF to test-only GraphQL mutations', async () => {
    const pair = issued((await login()).body);
    const authenticated = jest.spyOn(app.get(AuthService), 'authenticate');
    const nested = await request(server)
      .post('/graphql')
      .set(access(pair.access))
      .send({ query: '{ nestedAuthProbe { value } }' });
    expect(record(nested.body).errors).toBeUndefined();
    expect(authenticated.mock.calls.length >= 2).toBe(true);
    const cookies = cookieHeader(
      (await login(email, 'browser')).headers['set-cookie'],
    );
    const rejected = await request(server)
      .post('/graphql')
      .set({ ...browser, Cookie: cookies, 'X-HanoFlow-CSRF': '0' })
      .send({ query: 'mutation { authTestMutation }' });
    const errors = record(rejected.body).errors;
    expect(
      Array.isArray(errors) &&
        errors.some(
          (v: unknown) => record(record(v).extensions).code === 'FORBIDDEN',
        ),
    ).toBe(true);
    const accepted = await request(server)
      .post('/graphql')
      .set({ ...browser, Cookie: cookies })
      .send({ query: 'mutation { authTestMutation }' });
    expect(record(accepted.body).errors).toBeUndefined();
  });
  it('rejects copied proof objects, oversized password bytes and sensitive unknown field names', async () => {
    const pair = issued((await login()).body),
      auth = app.get(AuthService);
    const proof = await auth.authenticate(pair.access, 'MOBILE', '127.0.0.1');
    await expect(auth.me({ ...proof })).rejects.toMatchObject({ status: 401 });
    const oversized = await request(server)
      .post('/api/v1/auth/login')
      .set(native)
      .send({ email, password: '😀'.repeat(300) });
    expect(oversized.status).toBe(400);
    const secret = 'hfa_' + randomBytes(32).toString('base64url');
    const rejected = await request(server)
      .post('/api/v1/auth/login')
      .set(native)
      .send({ email, password, [secret]: true });
    expect(rejected.status).toBe(400);
    expect(JSON.stringify(rejected.body).includes(secret)).toBe(false);
  });
  it('bounds concurrent login state without increasing native hashing capacity', async () => {
    const checked = jest.spyOn(app.get(PasswordHasher), 'verify');
    const results = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(server)
          .post('/api/v1/auth/login')
          .set(native)
          .send({ email, password: randomBytes(24).toString('base64url') }),
      ),
    );
    expect(results.every((r) => [401, 503].includes(r.status))).toBe(true);
    expect(results.some((r) => r.status === 503)).toBe(true);
    expect(checked.mock.calls.length <= 3).toBe(true);
  });
  it('preserves browser idle/absolute limits during selection and extends idle only on successful refresh', async () => {
    const initial = await login(email, 'browser'),
      body = record(initial.body);
    if (typeof body.sessionId !== 'string')
      throw new Error('Missing browser session');
    const idle = new Date(Date.now() + 60000),
      absolute = new Date(Date.now() + 90000);
    await fixture.session.update({
      where: { id: body.sessionId },
      data: { idleExpiresAt: idle, absoluteExpiresAt: absolute },
    });
    const before = await fixture.session.findUniqueOrThrow({
      where: { id: body.sessionId },
    });
    const selected = await request(server)
      .post('/api/v1/auth/select-tenant')
      .set({
        ...browser,
        Cookie: cookieHeader(initial.headers['set-cookie']),
        'X-HanoFlow-Expected-Tenant': 'identity',
        'X-HanoFlow-Context-Version': '1',
      })
      .send({ tenantId: tenant });
    expect(selected.status).toBe(200);
    const after = await fixture.session.findUniqueOrThrow({
      where: { id: body.sessionId },
    });
    expect(after.idleExpiresAt.getTime()).toBe(idle.getTime());
    expect(after.absoluteExpiresAt.getTime()).toBe(absolute.getTime());
    expect(after.lastActivityAt.getTime()).toBe(
      before.lastActivityAt.getTime(),
    );
    expect('accessToken' in record(selected.body)).toBe(false);
    const dates = record(selected.body);
    expect(
      new Date(String(dates.accessExpiresAt)).getTime() <= idle.getTime() &&
        new Date(String(dates.refreshExpiresAt)).getTime() <= idle.getTime(),
    ).toBe(true);
    const refreshed = await request(server)
      .post('/api/v1/auth/refresh')
      .set({ ...browser, Cookie: cookieHeader(selected.headers['set-cookie']) })
      .send({});
    expect(refreshed.status).toBe(200);
    const final = await fixture.session.findUniqueOrThrow({
      where: { id: body.sessionId },
    });
    expect(final.idleExpiresAt.getTime()).toBe(absolute.getTime());
    expect(final.absoluteExpiresAt.getTime()).toBe(absolute.getTime());
  });
  it('rejects extraneous native bearer credentials on login/refresh without consuming refresh', async () => {
    const pair = issued((await login()).body);
    expect(
      (
        await request(server)
          .post('/api/v1/auth/login')
          .set(access(pair.access))
          .send({ email, password })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(server)
          .post('/api/v1/auth/refresh')
          .set(access(pair.access))
          .send({ refreshToken: pair.refresh })
      ).status,
    ).toBe(400);
    expect(
      (
        await fixture.refreshToken.findFirstOrThrow({
          where: { sessionId: pair.id },
        })
      ).consumedAt,
    ).toBeNull();
  });
  it('uses generic bounded failures for unknown, missing, unsupported, wrong and ineligible credentials', async () => {
    const absent = await seed('ACTIVE', true, false),
      unsupported = await seed(),
      suspended = await seed('SUSPENDED'),
      unverified = await seed('ACTIVE', false);
    await fixture.passwordCredential.update({
      where: { userId: unsupported.id },
      data: { passwordHash: 'unsupported-fixture-value' },
    });
    for (const [label, address, secret] of [
      ['unknown', 'absent-' + randomUUID() + '@example.test', password],
      ['missing', absent.email, password],
      ['unsupported', unsupported.email, password],
      ['wrong', email, randomBytes(24).toString('hex')],
      ['suspended', suspended.email, password],
      ['unverified', unverified.email, password],
    ] as const) {
      const start = performance.now();
      const result = await request(server)
        .post('/api/v1/auth/login')
        .set(native)
        .send({ email: address, password: secret });
      const ms = performance.now() - start;
      measurements.push({ label, ms });
      expect(result.status).toBe(401);
      expect(record(result.body).message).toBe('Invalid credentials');
      expect(ms >= 240).toBe(true);
    }
  });
  it.each([
    'credential',
    'credential-time',
    'updated-time',
    'suspension',
    'verification',
    'email',
  ] as const)(
    'revalidates %s changes after real password verification outside locks',
    async (change) => {
      const account = await seed();
      const hasher = app.get(PasswordHasher),
        verify = hasher.verify.bind(hasher);
      jest
        .spyOn(hasher, 'verify')
        .mockImplementationOnce(async (secret, encoded) => {
          const result = await verify(secret, encoded);
          if (
            change === 'credential' ||
            change === 'credential-time' ||
            change === 'updated-time'
          ) {
            const before = await fixture.passwordCredential.findUniqueOrThrow({
              where: { userId: account.id },
            });
            await fixture.passwordCredential.update({
              where: { userId: account.id },
              data: {
                passwordHash:
                  change === 'credential'
                    ? await hasher.hash(randomBytes(24).toString('base64url'))
                    : before.passwordHash,
                passwordChangedAt:
                  change === 'credential-time'
                    ? new Date(Date.now() + 1000)
                    : before.passwordChangedAt,
                updatedAt:
                  change === 'updated-time'
                    ? new Date(Date.now() + 1000)
                    : before.updatedAt,
              },
            });
          } else
            await fixture.user.update({
              where: { id: account.id },
              data:
                change === 'suspension'
                  ? { status: 'SUSPENDED' }
                  : change === 'verification'
                    ? { emailVerifiedAt: null }
                    : {
                        email: 'changed-' + account.id + '@example.test',
                        canonicalEmail:
                          'changed-' + account.id + '@example.test',
                      },
            });
          return result;
        });
      const result = await request(server)
        .post('/api/v1/auth/login')
        .set(native)
        .send({ email: account.email, password });
      expect(result.status).toBe(401);
      expect(
        await fixture.session.count({ where: { userId: account.id } }),
      ).toBe(0);
    },
  );
  it('preserves logout-all serialization with concurrent session creation', async () => {
    const initial = issued((await login()).body);
    const results = await Promise.all([
      request(server)
        .post('/api/v1/auth/logout-all')
        .set(access(initial.access))
        .send({}),
      request(server)
        .post('/api/v1/auth/login')
        .set(native)
        .send({ email, password }),
    ]);
    expect(results.map((r) => r.status)).toEqual([204, 200]);
    expect(
      (await fixture.session.findUniqueOrThrow({ where: { id: initial.id } }))
        .revocationReason,
    ).toBe('REVOKE_ALL');
  });
  it('enforces atomic limits across two application instances without raw identifiers in Redis keys', async () => {
    second = await application(false);
    const one = app.get(AuthRateService),
      two = second.get(AuthRateService);
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) =>
        (i % 2 ? one : two).admit('login-pair', 'private-account-and-source'),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
    expect(
      results.filter(
        (r) => r.status === 'rejected' && r.reason instanceof AuthRateDenied,
      ),
    ).toHaveLength(1);
    const keys = (
      await admin.scan('0', 'MATCH', prefix + ':auth:v1:{auth}:*', 'COUNT', 100)
    )[1];
    expect(
      keys.every((k) => k.endsWith(':budget') || /:[0-9a-f]{64}$/.test(k)),
    ).toBe(true);
  });
  it('bounds namespace keys including bookkeeping and handles Redis-time windows and expiry', async () => {
    const rate = app.get(AuthRateService);
    for (let i = 0; i < 9999; i += 32)
      await Promise.all(
        Array.from({ length: Math.min(32, 9999 - i) }, (_, n) =>
          rate.admit('login-account', 'capacity-' + (i + n)),
        ),
      );
    await expect(
      rate.admit('login-account', 'capacity-overflow'),
    ).rejects.toMatchObject({ status: 503 });
    expect(await admin.zcard(prefix + ':auth:v1:{auth}:budget')).toBe(9999);
    await cleanupKeys();
    const tracker = prefix + ':auth:v1:{auth}:budget',
      counter = prefix + ':auth:v1:{auth}:window-test';
    // Short windows exercise the same Lua in this isolated test only. Production
    // thresholds are fixed constants and cannot be relaxed through configuration.
    await admin.eval(AUTH_RATE_SCRIPT, 2, tracker, counter, 1, 100);
    const time = await admin.time();
    const now = Number(time[0]) * 1000 + Math.floor(Number(time[1]) / 1000);
    await delay(105 - (now % 100));
    const result: unknown = await admin.eval(
      AUTH_RATE_SCRIPT,
      2,
      tracker,
      counter,
      1,
      100,
    );
    expect(Array.isArray(result) && result[0] === 1).toBe(true);
    expect(await admin.pttl(counter)).toBeGreaterThan(0);
  });
  it('sets Retry-After on explicit denials and excludes credentials from errors, caching and logs', async () => {
    const captured: unknown[] = [];
    jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation((...args: unknown[]) => {
        captured.push(args);
      });
    let status = 0;
    let retry: unknown;
    for (let i = 0; i < 6; i++) {
      const r = await request(server)
        .post('/api/v1/auth/login')
        .set({ ...native, 'X-Forwarded-For': '192.0.2.' + (i + 1) })
        .send({ email, password: randomBytes(24).toString('hex') });
      status = r.status;
      retry = r.headers['retry-after'];
    }
    expect(status).toBe(429);
    expect(Number(retry) > 0).toBe(true);
    const serialized = JSON.stringify(captured);
    expect(
      serialized.includes(password) ||
        serialized.includes('passwordHash') ||
        serialized.includes('Authorization') ||
        serialized.includes(email),
    ).toBe(false);
    const bad = await request(server).get(
      '/api/v1/auth/unknown/hfa_' + randomBytes(32).toString('base64url'),
    );
    expect(String(record(bad.body).path).includes('hfa_')).toBe(false);
  });
  it('fails issuance closed during isolated Redis outage, preserves tokens and recovers without replaying commands', async () => {
    const a = issued((await login()).body),
      b = issued((await login(otherEmail)).body);
    await lifecycle('stop');
    try {
      expect((await request(server).get('/api/v1/health')).status).toBe(200);
      expect((await request(server).get('/api/v1/health/ready')).status).toBe(
        503,
      );
      expect(
        (await request(server).get('/api/v1/auth/me').set(access(a.access)))
          .status,
      ).toBe(200);
      const start = performance.now();
      expect(
        (
          await request(server)
            .post('/api/v1/auth/refresh')
            .set(native)
            .send({ refreshToken: a.refresh })
        ).status,
      ).toBe(503);
      expect(performance.now() - start < 2500).toBe(true);
      expect(
        (
          await fixture.refreshToken.findFirstOrThrow({
            where: { sessionId: a.id },
          })
        ).consumedAt,
      ).toBeNull();
      expect(
        (
          await request(server)
            .post('/api/v1/auth/login')
            .set(native)
            .send({ email, password })
        ).status,
      ).toBe(503);
      expect(
        (
          await request(server)
            .post('/api/v1/auth/logout-all')
            .set(access(b.access))
            .send({})
        ).status,
      ).toBe(204);
    } finally {
      await lifecycle('start');
    }
    let recovered = false;
    for (let i = 0; i < 30; i++) {
      try {
        await app.get(AuthRateService).admit('login-account', 'recovery-probe');
        recovered = true;
        break;
      } catch {
        await delay(100);
      }
    }
    expect(recovered).toBe(true);
    expect(
      (
        await request(server)
          .post('/api/v1/auth/refresh')
          .set(native)
          .send({ refreshToken: a.refresh })
      ).status,
    ).toBe(200);
    await verifyRedisTestIdentity(admin, target);
  });
});
