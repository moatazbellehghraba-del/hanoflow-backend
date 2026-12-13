import './setup-database-env.js';
import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../src/generated/prisma/client.js';
import { createFixtureClient } from './helpers/database-fixture.js';
import { getTestDatabaseUrl } from './helpers/database-target.js';

const rollback = new Error('Roll back append-only receipt fixtures');
type Tx = Prisma.TransactionClient;

describe('Self-service creation receipt persistence', () => {
  let fixture: PrismaClient;
  beforeAll(async () => {
    fixture = await createFixtureClient();
  });
  afterAll(async () => {
    await fixture?.$disconnect();
  });

  async function seed(tx: Tx) {
    const email = randomUUID() + '@example.test';
    const creator = await tx.user.create({
      data: {
        email,
        canonicalEmail: email,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
      select: { id: true },
    });
    const tenant = await tx.tenant.create({
      data: { name: 'Receipt fixture', slug: randomUUID(), status: 'ACTIVE' },
      select: { id: true },
    });
    return {
      tenantId: tenant.id,
      creatorUserId: creator.id,
      attemptId: randomUUID(),
    };
  }

  function scenario(
    work: (tx: Tx, data: Awaited<ReturnType<typeof seed>>) => Promise<void>,
  ) {
    return fixture.$transaction(
      async (tx) => {
        await work(tx, await seed(tx));
        throw rollback;
      },
      { maxWait: 1000, timeout: 5000 },
    );
  }

  it('creates a receipt at the database statement timestamp', async () => {
    await expect(
      scenario(async (tx, data) => {
        const [before] = await tx.$queryRaw<Array<{ time: Date }>>`
        SELECT statement_timestamp()::timestamptz(3) AS time`;
        await tx.$executeRaw`SELECT pg_sleep(0.02)`;
        const receipt = await tx.selfServiceCompanyCreation.create({ data });
        const [after] = await tx.$queryRaw<Array<{ time: Date }>>`
        SELECT statement_timestamp()::timestamptz(3) AS time`;
        if (!before || !after) throw new Error('Missing database timestamps');
        expect(receipt).toMatchObject(data);
        expect(receipt.completedAt.getTime()).toBeGreaterThan(
          before.time.getTime(),
        );
        expect(receipt.completedAt.getTime()).toBeLessThanOrEqual(
          after.time.getTime(),
        );
        expect(
          await tx.selfServiceCompanyCreation.findUnique({
            where: { tenantId: data.tenantId },
          }),
        ).toEqual(receipt);
      }),
    ).rejects.toBe(rollback);
  });

  it.each(['tenant', 'attempt'] as const)(
    'rejects a duplicate %s receipt',
    async (key) => {
      await expect(
        scenario(async (tx, data) => {
          await tx.selfServiceCompanyCreation.create({ data });
          const other = await seed(tx);
          await tx.selfServiceCompanyCreation.create({
            data:
              key === 'tenant'
                ? { ...other, tenantId: data.tenantId }
                : { ...other, attemptId: data.attemptId },
          });
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
    },
  );

  it.each(['tenantId', 'creatorUserId'] as const)(
    'rejects a nonexistent %s',
    async (field) => {
      await expect(
        scenario(async (tx, data) => {
          await tx.selfServiceCompanyCreation.create({
            data: { ...data, [field]: randomUUID() },
          });
        }),
      ).rejects.toMatchObject({ code: 'P2003' });
    },
  );

  it('requires its caller-supplied fields', async () => {
    await expect(
      scenario(async (tx, data) => {
        await tx.$executeRaw`INSERT INTO public."SelfServiceCompanyCreation" ("tenantId","creatorUserId")
        VALUES (${data.tenantId}::uuid,${data.creatorUserId}::uuid)`;
      }),
    ).rejects.toThrow(/null value in column "attemptId"/);
  });

  it('denies fixture overrides of the generated completion time', async () => {
    await expect(
      scenario(async (tx, data) => {
        await tx.selfServiceCompanyCreation.create({
          data: { ...data, completedAt: new Date(0) },
        });
      }),
    ).rejects.toThrow('permission denied for table SelfServiceCompanyCreation');
  });

  it.each(['tenant', 'creator'] as const)(
    'restricts deletion of the referenced %s',
    async (target) => {
      await expect(
        scenario(async (tx, data) => {
          await tx.selfServiceCompanyCreation.create({ data });
          if (target === 'tenant')
            await tx.tenant.delete({ where: { id: data.tenantId } });
          else await tx.user.delete({ where: { id: data.creatorUserId } });
        }),
      ).rejects.toMatchObject({ code: 'P2003' });
    },
  );

  it.each(['tenant', 'creator'] as const)(
    'prevents changing the referenced %s identifier',
    async (target) => {
      await expect(
        scenario(async (tx, data) => {
          await tx.selfServiceCompanyCreation.create({ data });
          if (target === 'tenant')
            await tx.tenant.update({
              where: { id: data.tenantId },
              data: { id: randomUUID() },
            });
          else
            await tx.user.update({
              where: { id: data.creatorUserId },
              data: { id: randomUUID() },
            });
        }),
      ).rejects.toThrow(/immutable/i);
    },
  );

  it.each(['update', 'delete', 'truncate'] as const)(
    'denies fixture %s on receipts',
    async (operation) => {
      await expect(
        scenario(async (tx, data) => {
          await tx.selfServiceCompanyCreation.create({ data });
          if (operation === 'update')
            await tx.selfServiceCompanyCreation.update({
              where: { tenantId: data.tenantId },
              data: { attemptId: randomUUID() },
            });
          else if (operation === 'delete')
            await tx.selfServiceCompanyCreation.delete({
              where: { tenantId: data.tenantId },
            });
          else
            await tx.$executeRaw`TRUNCATE public."SelfServiceCompanyCreation"`;
        }),
      ).rejects.toThrow(
        'permission denied for table SelfServiceCompanyCreation',
      );
    },
  );

  it('retains the original creator after lifecycle changes', async () => {
    await expect(
      scenario(async (tx, data) => {
        const original = await tx.selfServiceCompanyCreation.create({ data });
        const successor = await seed(tx);
        const member = await tx.membership.create({
          data: {
            tenantId: data.tenantId,
            userId: data.creatorUserId,
            joinedAt: new Date(0),
          },
        });
        const newOwner = await tx.membership.create({
          data: { tenantId: data.tenantId, userId: successor.creatorUserId },
        });
        const role = await tx.role.create({
          data: { tenantId: data.tenantId, code: 'OWNER', name: 'OWNER' },
        });
        const originalGrant = await tx.membershipRole.create({
          data: {
            tenantId: data.tenantId,
            membershipId: member.id,
            roleId: role.id,
          },
        });
        await tx.membershipRole.create({
          data: {
            tenantId: data.tenantId,
            membershipId: newOwner.id,
            roleId: role.id,
          },
        });
        await tx.membershipRole.update({
          where: { id: originalGrant.id },
          data: {
            removedAt: new Date(),
            removedByUserId: successor.creatorUserId,
          },
        });
        await tx.tenant.update({
          where: { id: data.tenantId },
          data: { status: 'SUSPENDED' },
        });
        await tx.membership.update({
          where: { id: member.id },
          data: { status: 'REMOVED', removedAt: new Date() },
        });
        await tx.user.update({
          where: { id: data.creatorUserId },
          data: { status: 'DEACTIVATED' },
        });
        await tx.tenant.update({
          where: { id: data.tenantId },
          data: { status: 'CLOSED' },
        });
        expect(
          await tx.selfServiceCompanyCreation.findUnique({
            where: { tenantId: data.tenantId },
          }),
        ).toEqual(original);
      }),
    ).rejects.toBe(rollback);
  });

  it('finds multiple receipts per creator with the dedicated B-tree', async () => {
    await expect(
      scenario(async (tx, data) => {
        const other = await seed(tx);
        await tx.selfServiceCompanyCreation.create({ data });
        await tx.selfServiceCompanyCreation.create({
          data: { ...other, creatorUserId: data.creatorUserId },
        });
        expect(
          await tx.selfServiceCompanyCreation.count({
            where: { creatorUserId: data.creatorUserId },
          }),
        ).toBe(2);
        await tx.$executeRaw`SET LOCAL enable_seqscan=off`;
        const plan = await tx.$queryRaw`EXPLAIN (FORMAT JSON)
        SELECT "tenantId" FROM public."SelfServiceCompanyCreation" WHERE "creatorUserId"=${data.creatorUserId}::uuid`;
        expect(JSON.stringify(plan)).toContain(
          'SelfServiceCompanyCreation_creatorUserId_tenantId_idx',
        );
      }),
    ).rejects.toBe(rollback);
  });

  it('leaves a tenant without an explicit receipt unattributed', async () => {
    await expect(
      scenario(async (tx, data) => {
        expect(
          await tx.selfServiceCompanyCreation.findUnique({
            where: { tenantId: data.tenantId },
          }),
        ).toBeNull();
      }),
    ).rejects.toBe(rollback);
  });

  it('leaves no receipt after the owning transaction rolls back', async () => {
    const attemptId = randomUUID();
    await expect(
      scenario(async (tx, data) => {
        await tx.selfServiceCompanyCreation.create({
          data: { ...data, attemptId },
        });
      }),
    ).rejects.toBe(rollback);
    expect(
      await fixture.selfServiceCompanyCreation.findUnique({
        where: { attemptId },
      }),
    ).toBeNull();
  });

  it('uses the actual isolated fixture login without development CONNECT', async () => {
    const rows = await fixture.$queryRaw<Array<{ safe: boolean }>>`
      SELECT current_database()='hanoflow_test' AND current_user='hanoflow_test_fixture'
        AND session_user=current_user AND NOT has_database_privilege(current_user,'hanoflow','CONNECT') AS safe`;
    expect(rows).toEqual([{ safe: true }]);
  });

  it('denies receipt reads under an actual runtime transaction even with context settings', async () => {
    const runtime = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: getTestDatabaseUrl(process.env),
        max: 1,
        connectionTimeoutMillis: 2000,
        statement_timeout: 2000,
      }),
    });
    try {
      await expect(
        runtime.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT set_config('app.tenant_id',${randomUUID()},true),
          set_config('app.user_id',${randomUUID()},true),set_config('app.access_path','tenant',true)`;
          return tx.selfServiceCompanyCreation.findMany();
        }),
      ).rejects.toThrow(
        'permission denied for table SelfServiceCompanyCreation',
      );
    } finally {
      await runtime.$disconnect();
    }
  });
});
