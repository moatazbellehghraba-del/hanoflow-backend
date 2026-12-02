import 'reflect-metadata';
import './setup-database-env.js';
import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../src/generated/prisma/client.js';
import { verifyRuntimeIdentity } from '../src/infrastructure/database/runtime-identity.js';
import { createFixtureClient } from './helpers/database-fixture.js';
import { getTestDatabaseUrl } from './helpers/database-target.js';

describe('Approved indexed credential capability under actual runtime', () => {
  let runtime: PrismaClient;
  let fixture: PrismaClient;
  const ids = [randomUUID(), randomUUID()];
  const email = `lookup-${ids[0]}@example.test`;
  beforeAll(async () => {
    runtime = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: getTestDatabaseUrl(process.env),
        max: 1,
        connectionTimeoutMillis: 2000,
        statement_timeout: 2000,
        query_timeout: 3000,
      }),
      log: [],
    });
    fixture = await createFixtureClient();
    await verifyRuntimeIdentity(runtime);
    for (const id of ids)
      await fixture.user.create({
        data: {
          id,
          email: id === ids[0] ? email : `lookup-${id}@example.test`,
          canonicalEmail: id === ids[0] ? email : `lookup-${id}@example.test`,
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
        },
      });
    await fixture.passwordCredential.create({
      data: {
        userId: ids[0] ?? '',
        passwordHash: 'isolated-unsupported-credential-fixture',
      },
    });
  });
  afterAll(async () => {
    if (fixture) {
      await fixture.passwordCredential.deleteMany({
        where: { userId: { in: ids } },
      });
      await fixture.user.deleteMany({ where: { id: { in: ids } } });
      await fixture.$disconnect();
    }
    await runtime?.$disconnect();
  });
  async function context(
    tx: Prisma.TransactionClient,
    path: string,
    value: string,
    id = ids[0] ?? '',
  ) {
    await tx.$queryRaw`SELECT set_config('app.access_path',${path},true),set_config('app.login_email',${value},true),set_config('app.login_user_id',${id},true),set_config('app.user_id',${id},true)`;
  }
  it('verifies the exact runtime identity and single approved executable definer', async () => {
    await expect(verifyRuntimeIdentity(runtime)).resolves.toBeUndefined();
  });
  it('returns a selector and then one bound credential using the same restricted transaction', async () => {
    await runtime.$transaction(
      async (tx) => {
        await context(tx, 'auth_lookup', email);
        const who = await tx.$queryRaw<
          Array<{ role: string; login: string }>
        >`SELECT current_user role,session_user login`;
        expect(who[0]).toEqual({
          role: 'hanoflow_runtime',
          login: 'hanoflow_runtime',
        });
        const found = await tx.$queryRaw<
          Array<{ id: string }>
        >`SELECT hf_security.find_login_user_id(${email}::text) id`;
        expect(found[0]?.id).toBe(ids[0]);
        const credential = await tx.passwordCredential.findUnique({
          where: { userId: ids[0] ?? '' },
          select: {
            userId: true,
            passwordHash: true,
            passwordChangedAt: true,
            updatedAt: true,
          },
        });
        expect(credential?.userId).toBe(ids[0]);
        const user = await tx.$queryRaw<
          Array<{ id: string }>
        >`SELECT id FROM public."User" WHERE id=${ids[0]}::uuid FOR UPDATE`;
        expect(user).toHaveLength(1);
        const locked = await tx.$queryRaw<
          Array<{ userId: string }>
        >`SELECT "userId" FROM public."PasswordCredential" WHERE "userId"=${ids[0]}::uuid FOR SHARE`;
        expect(locked).toHaveLength(1);
      },
      { maxWait: 1000, timeout: 5000 },
    );
  });
  it.each(['', 'session', 'tenant', 'incorrect'])(
    'denies credentials outside auth context %s',
    async (path) => {
      await runtime.$transaction(async (tx) => {
        await context(tx, path, email);
        expect(await tx.passwordCredential.count()).toBe(0);
        const rows = await tx.$queryRaw<
          Array<{ id: string | null }>
        >`SELECT hf_security.find_login_user_id(${email}::text) id`;
        expect(rows[0]?.id).toBeNull();
      });
    },
  );
  it.each(['', 'INVALID', email.toUpperCase(), 'x'.repeat(1017)])(
    'fails closed for invalid canonical context %#',
    async (value) => {
      await runtime.$transaction(async (tx) => {
        await context(tx, 'auth_lookup', value);
        const rows = await tx.$queryRaw<
          Array<{ id: string | null }>
        >`SELECT hf_security.find_login_user_id(${email}::text) id`;
        expect(rows[0]?.id).toBeNull();
        expect(await tx.passwordCredential.count()).toBe(0);
      });
    },
  );
  it('binds the credential ID and clears visibility on transition and physical connection reuse', async () => {
    const pid = (
      await runtime.$queryRaw<
        Array<{ pid: number }>
      >`SELECT pg_backend_pid() pid`
    )[0]?.pid;
    await runtime.$transaction(async (tx) => {
      await context(tx, 'auth_lookup', email, ids[1]);
      expect(await tx.passwordCredential.count()).toBe(0);
      await context(tx, 'auth_lookup', email);
      expect(await tx.passwordCredential.count()).toBe(1);
      await context(tx, 'session', '');
      expect(await tx.passwordCredential.count()).toBe(0);
    });
    expect(
      (
        await runtime.$queryRaw<
          Array<{ pid: number }>
        >`SELECT pg_backend_pid() pid`
      )[0]?.pid,
    ).toBe(pid);
    expect(await runtime.passwordCredential.count()).toBe(0);
  });
  it('preserves hidden email columns and prohibits hash mutation', async () => {
    await expect(
      runtime.$queryRaw`SELECT email,"canonicalEmail" FROM public."User"`,
    ).rejects.toThrow();
    await expect(
      runtime.$transaction(async (tx) => {
        await context(tx, 'auth_lookup', email);
        await tx.$executeRaw`UPDATE public."PasswordCredential" SET "passwordHash"='not-authorized' WHERE "userId"=${ids[0]}::uuid`;
      }),
    ).rejects.toThrow();
  });
  it('rejects reassignment to an existing User without a credential', async () => {
    await expect(
      runtime.$transaction(async (tx) => {
        await context(tx, 'auth_lookup', email);
        await tx.$executeRaw`UPDATE public."PasswordCredential" SET "userId"=${ids[1]}::uuid WHERE "userId"=${ids[0]}::uuid`;
      }),
    ).rejects.toThrow();
    expect(
      await fixture.passwordCredential.count({ where: { userId: ids[0] } }),
    ).toBe(1);
  });
});
