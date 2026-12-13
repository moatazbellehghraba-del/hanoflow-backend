import 'reflect-metadata';
import './setup-database-env.js';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  PrismaClient,
  type Prisma,
  type UserStatus,
} from '../src/generated/prisma/client.js';
import { TenantAuditWriter } from '../src/modules/audit/tenant-audit.writer.js';
import { RoleProvisioner } from '../src/modules/authorization/role-provisioner.service.js';
import {
  ROLE_CODES,
  ROLE_MATRIX,
} from '../src/modules/authorization/permission.catalog.js';
import {
  TenantProvisioningError,
  TenantProvisioningService,
} from '../src/modules/onboarding/tenant-provisioning.service.js';
import { createProvisioningProofHarness } from './fixtures/tenant-provisioning-proof.js';
import { createFixtureClient } from './helpers/database-fixture.js';
import { getTestDatabaseUrl } from './helpers/database-target.js';

type Tx = Prisma.TransactionClient;
const txOptions = { maxWait: 1000, timeout: 5000 } as const;
const failedWrite = new Error('Rollback owned test transaction');

describe('Test-only tenant provisioning on guarded PostgreSQL', () => {
  const harness = createProvisioningProofHarness();
  const writer = new TenantAuditWriter();
  const core = new TenantProvisioningService(
    harness.verify,
    new RoleProvisioner(writer),
    writer,
  );
  let fixture: PrismaClient;
  let peer: PrismaClient;
  beforeAll(async () => {
    fixture = await createFixtureClient();
    peer = await createFixtureClient();
  });

  afterAll(async () => {
    try {
      if (fixture) {
        const where = { tenantId: { in: harness.tenants() } };
        await fixture.auditEvent.deleteMany({ where });
        await fixture.membershipRole.deleteMany({ where });
        await fixture.rolePermission.deleteMany({ where });
        await fixture.membership.deleteMany({ where });
        await fixture.role.deleteMany({ where });
        await fixture.tenant.deleteMany({
          where: { id: { in: harness.tenants() } },
        });
        await fixture.user.deleteMany({
          where: { id: { in: harness.users() } },
        });
      }
    } finally {
      await fixture?.$disconnect();
      await peer?.$disconnect();
    }
  });

  async function user(status: UserStatus = 'ACTIVE', verified = true) {
    const id = harness.allocateUser();
    const email = id + '@example.test';
    await fixture.user.create({
      data: {
        id,
        email,
        canonicalEmail: email,
        status,
        emailVerifiedAt: verified ? new Date() : null,
      },
    });
    return id;
  }

  function binding(
    tenantId: string,
    ownerId: string,
    expiresAt = Date.now() + 30_000,
  ) {
    return {
      tenantId,
      ownerId,
      actorId: ownerId,
      expiresAt,
      correlationId: randomUUID(),
    };
  }

  function pending(ownerId: string, slug = randomUUID()) {
    return harness.issue({
      ...binding(harness.allocateTenant(), ownerId),
      purpose: 'create_pending',
      name: 'Test workspace',
      slug,
    });
  }

  function activate(tenantId: string, ownerId: string) {
    return harness.issue({
      ...binding(tenantId, ownerId),
      purpose: 'activate_first_owner',
    });
  }

  async function setup(ownerId: string) {
    const proof = pending(ownerId);
    await fixture.$transaction(
      (tx) => core.createPendingIn(tx, proof),
      txOptions,
    );
    return proof;
  }

  async function assertPending(tenantId: string, auditCount = 1) {
    expect(
      await fixture.tenant.findUnique({
        where: { id: tenantId },
        select: { status: true },
      }),
    ).toEqual({ status: 'PENDING' });
    expect(await fixture.membership.count({ where: { tenantId } })).toBe(0);
    expect(await fixture.role.count({ where: { tenantId } })).toBe(0);
    expect(await fixture.rolePermission.count({ where: { tenantId } })).toBe(0);
    expect(await fixture.membershipRole.count({ where: { tenantId } })).toBe(0);
    expect(await fixture.auditEvent.count({ where: { tenantId } })).toBe(
      auditCount,
    );
  }

  async function assertActivated(tenantId: string, ownerId: string) {
    expect(
      await fixture.tenant.findUnique({
        where: { id: tenantId },
        select: { status: true },
      }),
    ).toEqual({ status: 'ACTIVE' });
    const roles = await fixture.role.findMany({
      where: { tenantId },
      select: {
        code: true,
        status: true,
        templateVersion: true,
        permissions: { select: { permissionCode: true, scope: true } },
      },
    });
    expect(roles.map((role) => role.code).sort()).toEqual(
      [...ROLE_CODES].sort(),
    );
    for (const role of roles) {
      expect(role).toMatchObject({ status: 'ACTIVE', templateVersion: 1 });
      expect(role.permissions).toHaveLength(ROLE_MATRIX[role.code].length);
      expect(role.permissions.every((p) => p.scope === 'TENANT')).toBe(true);
      expect(role.permissions.map((p) => p.permissionCode).sort()).toEqual(
        [...ROLE_MATRIX[role.code]].sort(),
      );
    }
    const [owner] = await fixture.membership.findMany({
      where: { tenantId },
      select: {
        id: true,
        userId: true,
        status: true,
        roles: {
          select: {
            removedAt: true,
            grantedByUserId: true,
            role: { select: { code: true } },
          },
        },
      },
    });
    expect(await fixture.membership.count({ where: { tenantId } })).toBe(1);
    expect(owner).toMatchObject({
      userId: ownerId,
      status: 'ACTIVE',
      roles: [
        { removedAt: null, grantedByUserId: null, role: { code: 'OWNER' } },
      ],
    });
    return owner?.id;
  }

  it('commits an ownerless pending tenant and one attributed audit event', async () => {
    const proof = await setup(await user());
    await assertPending(proof.tenantId);
    expect(
      await fixture.auditEvent.findFirst({
        where: { tenantId: proof.tenantId },
      }),
    ).toMatchObject({
      action: 'tenant.onboarding_started',
      actorUserId: proof.actorId,
      targetType: 'Tenant',
      targetId: proof.tenantId,
      correlationId: proof.correlationId,
    });
  });

  it('initializes the exact catalog and activates the owner with atomic attribution', async () => {
    const owner = await user();
    const { tenantId } = await setup(owner);
    const proof = activate(tenantId, owner);
    await expect(
      fixture.$transaction(
        (tx) => core.activateFirstOwnerIn(tx, proof),
        txOptions,
      ),
    ).resolves.toBe(tenantId);
    const membershipId = await assertActivated(tenantId, owner);
    expect(
      await fixture.auditEvent.findMany({
        where: { tenantId, correlationId: proof.correlationId },
        select: {
          action: true,
          actorUserId: true,
          targetId: true,
          targetType: true,
          metadata: true,
        },
        orderBy: { action: 'asc' },
      }),
    ).toEqual([
      {
        action: 'tenant.activated',
        actorUserId: owner,
        targetId: tenantId,
        targetType: 'Tenant',
        metadata: null,
      },
      {
        action: 'tenant.role_assigned',
        actorUserId: null,
        targetId: membershipId,
        targetType: 'Membership',
        metadata: { role: 'OWNER' },
      },
      {
        action: 'tenant.roles_provisioned',
        actorUserId: null,
        targetId: tenantId,
        targetType: 'Tenant',
        metadata: { count: 7 },
      },
    ]);
    await expect(
      fixture.$transaction(
        (tx) => core.activateFirstOwnerIn(tx, proof),
        txOptions,
      ),
    ).rejects.toBeInstanceOf(TenantProvisioningError);
  });

  it('composes creation and activation in the same transaction', async () => {
    const owner = await user();
    const creation = pending(owner);
    await fixture.$transaction(async (tx) => {
      await core.createPendingIn(tx, creation);
      await core.activateFirstOwnerIn(tx, activate(creation.tenantId, owner));
    }, txOptions);
    await assertActivated(creation.tenantId, owner);
  });

  it('reuses a valid preprovisioned catalog without duplicating its audit', async () => {
    const owner = await user();
    const { tenantId } = await setup(owner);
    const provisioner = new RoleProvisioner(writer);
    await expect(
      fixture.$transaction(
        (tx) => provisioner.provisionIn(tx, tenantId, randomUUID()),
        txOptions,
      ),
    ).resolves.toBe(7);
    await fixture.$transaction(
      (tx) => core.activateFirstOwnerIn(tx, activate(tenantId, owner)),
      txOptions,
    );
    await assertActivated(tenantId, owner);
    expect(
      await fixture.auditEvent.count({
        where: { tenantId, action: 'tenant.roles_provisioned' },
      }),
    ).toBe(1);
  });

  it.each(['partial', 'drifted'] as const)(
    'rejects a %s catalog',
    async (variant) => {
      const owner = await user();
      const { tenantId } = await setup(owner);
      if (variant === 'partial') {
        await fixture.role.create({
          data: { tenantId, code: 'ADMIN', name: 'ADMIN' },
        });
      } else {
        await fixture.$transaction(
          (tx) =>
            new RoleProvisioner(writer).provisionIn(tx, tenantId, randomUUID()),
          txOptions,
        );
        await fixture.role.update({
          where: { tenantId_code: { tenantId, code: 'ADMIN' } },
          data: { status: 'INACTIVE' },
        });
      }
      await expect(
        fixture.$transaction(
          (tx) => core.activateFirstOwnerIn(tx, activate(tenantId, owner)),
          txOptions,
        ),
      ).rejects.toBeInstanceOf(TenantProvisioningError);
      expect(await fixture.role.count({ where: { tenantId } })).toBe(
        variant === 'partial' ? 1 : 7,
      );
      expect(await fixture.membership.count({ where: { tenantId } })).toBe(0);
    },
  );

  it.each([
    ['SUSPENDED', true],
    ['DEACTIVATED', true],
    ['ACTIVE', false],
  ] as const)(
    'rejects owner eligibility %s / verified=%s',
    async (status, verified) => {
      const owner = await user(status, verified);
      const { tenantId } = await setup(owner);
      await expect(
        fixture.$transaction(
          (tx) => core.activateFirstOwnerIn(tx, activate(tenantId, owner)),
          txOptions,
        ),
      ).rejects.toBeInstanceOf(TenantProvisioningError);
      await assertPending(tenantId);
    },
  );

  it.each(['ACTIVE', 'SUSPENDED', 'CLOSED'] as const)(
    'rejects tenant status %s',
    async (status) => {
      const owner = await user();
      const { tenantId } = await setup(owner);
      await fixture.tenant.update({
        where: { id: tenantId },
        data: { status },
      });
      await expect(
        fixture.$transaction(
          (tx) => core.activateFirstOwnerIn(tx, activate(tenantId, owner)),
          txOptions,
        ),
      ).rejects.toBeInstanceOf(TenantProvisioningError);
      expect(await fixture.membership.count({ where: { tenantId } })).toBe(0);
    },
  );

  it('rejects even removed membership history', async () => {
    const owner = await user();
    const { tenantId } = await setup(owner);
    await fixture.membership.create({
      data: {
        tenantId,
        userId: owner,
        status: 'REMOVED',
        joinedAt: new Date(0),
        removedAt: new Date(),
      },
    });
    await expect(
      fixture.$transaction(
        (tx) => core.activateFirstOwnerIn(tx, activate(tenantId, owner)),
        txOptions,
      ),
    ).rejects.toBeInstanceOf(TenantProvisioningError);
    expect(await fixture.role.count({ where: { tenantId } })).toBe(0);
  });

  it('rejects forged, copied, substituted and wrong-purpose proofs', async () => {
    const owner = await user();
    const proof = pending(owner);
    const second = pending(owner);
    for (const invalid of [
      {},
      { ...proof },
      { ...proof, name: 'Substituted name' },
      { ...proof, slug: second.slug },
      { ...proof, tenantId: second.tenantId },
      { ...proof, ownerId: await user() },
      { ...proof, actorId: await user() },
      { ...proof, expiresAt: Date.now() + 100_000 },
      activate(proof.tenantId, owner),
    ]) {
      await expect(
        fixture.$transaction(
          (tx) => core.createPendingIn(tx, invalid),
          txOptions,
        ),
      ).rejects.toBeInstanceOf(TenantProvisioningError);
    }
    expect(
      await fixture.tenant.count({
        where: { id: { in: [proof.tenantId, second.tenantId] } },
      }),
    ).toBe(0);
  });

  it('rejects an expired proof and a proof from a different run', async () => {
    const owner = await user();
    const { tenantId } = await setup(owner);
    const expired = harness.issue({
      ...binding(tenantId, owner, Date.now() - 1),
      purpose: 'activate_first_owner',
    });
    await expect(
      fixture.$transaction(
        (tx) => core.activateFirstOwnerIn(tx, expired),
        txOptions,
      ),
    ).rejects.toBeInstanceOf(TenantProvisioningError);
    const unrelated = createProvisioningProofHarness();
    expect(() =>
      unrelated.issue({
        ...binding(tenantId, owner),
        purpose: 'activate_first_owner',
      }),
    ).toThrow('outside this test run');
    const foreignUser = unrelated.allocateUser();
    const foreignTenant = unrelated.allocateTenant();
    const foreign = unrelated.issue({
      ...binding(foreignTenant, foreignUser),
      purpose: 'activate_first_owner',
    });
    await expect(
      fixture.$transaction(
        (tx) => core.activateFirstOwnerIn(tx, foreign),
        txOptions,
      ),
    ).rejects.toBeInstanceOf(TenantProvisioningError);
    await assertPending(tenantId);
  });

  it('rejects valid test proof under the actual runtime identity even with forged context', async () => {
    const owner = await user();
    const proof = pending(owner);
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
          await tx.$queryRaw`SELECT set_config('app.bootstrap_tenant_id',${proof.tenantId},true)`;
          return core.createPendingIn(tx, proof);
        }, txOptions),
      ).rejects.toBeInstanceOf(TenantProvisioningError);
    } finally {
      await runtime.$disconnect();
    }
    expect(await fixture.tenant.count({ where: { id: proof.tenantId } })).toBe(
      0,
    );
  });

  it('gives concurrent slug creation a single winner without duplicate audit', async () => {
    const owner = await user();
    const first = pending(owner);
    const second = pending(owner, first.slug);
    const results = await Promise.allSettled([
      fixture.$transaction((tx) => core.createPendingIn(tx, first), txOptions),
      peer.$transaction((tx) => core.createPendingIn(tx, second), txOptions),
    ]);
    expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((x) => x.status === 'rejected')).toMatchObject({
      reason: { code: 'P2002' },
    });
    expect(
      await fixture.auditEvent.count({
        where: { tenantId: { in: [first.tenantId, second.tenantId] } },
      }),
    ).toBe(1);
  });

  it('serializes two owner activations on one tenant', async () => {
    const owners = [await user(), await user()] as const;
    const { tenantId } = await setup(owners[0]);
    const results = await Promise.allSettled([
      fixture.$transaction(
        (tx) => core.activateFirstOwnerIn(tx, activate(tenantId, owners[0])),
        txOptions,
      ),
      peer.$transaction(
        (tx) => core.activateFirstOwnerIn(tx, activate(tenantId, owners[1])),
        txOptions,
      ),
    ]);
    expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((x) => x.status === 'rejected');
    expect(rejected?.reason).toBeInstanceOf(TenantProvisioningError);
    await assertActivated(
      tenantId,
      owners[results[0].status === 'fulfilled' ? 0 : 1],
    );
    expect(
      await fixture.auditEvent.count({
        where: { tenantId, action: 'tenant.activated' },
      }),
    ).toBe(1);
  });

  it('rechecks eligibility after waiting for a concurrent User status update', async () => {
    const owner = await user();
    const { tenantId } = await setup(owner);
    let started: (pid: number) => void = () => undefined;
    const began = new Promise<number>((resolve) => {
      started = resolve;
    });
    const running: Array<Promise<unknown>> = [];
    await fixture.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: owner },
        data: { status: 'SUSPENDED' },
      });
      running.push(
        peer.$transaction(async (other) => {
          const [backend] = await other.$queryRaw<
            Array<{ pid: number }>
          >`SELECT pg_backend_pid() pid`;
          if (!backend) throw new Error('Missing contender process');
          started(backend.pid);
          return core.activateFirstOwnerIn(other, activate(tenantId, owner));
        }, txOptions),
      );
      // Handle rejection while the locker is polling and before the final assertion.
      void running[0]?.catch(() => undefined);
      const pid = await Promise.race([began, delay(400, 0)]);
      if (!pid) throw new Error('Contender did not start');
      const deadline = Date.now() + 450;
      do {
        const [lock] = await tx.$queryRaw<Array<{ blocked: boolean }>>`
          SELECT pg_backend_pid()=ANY(pg_blocking_pids(${pid}::integer)) AS blocked`;
        if (lock?.blocked) return;
        await delay(10);
      } while (Date.now() < deadline);
      throw new Error('Contender never waited on the owner lock');
    }, txOptions);
    await expect(Promise.all(running)).rejects.toBeInstanceOf(
      TenantProvisioningError,
    );
    await assertPending(tenantId);
  });

  it('bounds tenant lock contention and retains pending state', async () => {
    const owner = await user();
    const { tenantId } = await setup(owner);
    await fixture.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM public."Tenant" WHERE id=${tenantId}::uuid FOR UPDATE`;
      await expect(
        peer.$transaction(
          (other) =>
            core.activateFirstOwnerIn(other, activate(tenantId, owner)),
          txOptions,
        ),
      ).rejects.toThrow(/lock timeout/i);
    }, txOptions);
    await assertPending(tenantId);
  });

  it('restores a previously committed pending tenant when the owner grant fails after membership insertion', async () => {
    const owner = await user();
    const { tenantId } = await setup(owner);
    await expect(
      fixture.$transaction(async (tx) => {
        const fault = new Proxy(tx, {
          get(target, property, receiver) {
            if (property === 'membershipRole')
              return {
                async create() {
                  expect(
                    await target.membership.count({ where: { tenantId } }),
                  ).toBe(1);
                  throw failedWrite;
                },
              };
            const value: unknown = Reflect.get(target, property, receiver);
            return value;
          },
        });
        await core.activateFirstOwnerIn(fault, activate(tenantId, owner));
      }, txOptions),
    ).rejects.toBe(failedWrite);
    await assertPending(tenantId);
  });

  it.each([
    'onboarding_started',
    'roles_provisioned',
    'role_assigned',
    'activated',
  ] as const)(
    'rolls back all composed writes after the %s audit write fails',
    async (phase) => {
      class FailingWriter extends TenantAuditWriter {
        override async write(
          tx: Tx,
          event: Parameters<TenantAuditWriter['write']>[1],
        ) {
          await super.write(tx, event);
          if (event.kind === phase) throw failedWrite;
        }
      }
      const audit = new FailingWriter();
      const failing = new TenantProvisioningService(
        harness.verify,
        new RoleProvisioner(audit),
        audit,
      );
      const owner = await user();
      const creation = pending(owner);
      await expect(
        fixture.$transaction(async (tx) => {
          await failing.createPendingIn(tx, creation);
          await failing.activateFirstOwnerIn(
            tx,
            activate(creation.tenantId, owner),
          );
        }, txOptions),
      ).rejects.toThrow();
      expect(
        await fixture.tenant.count({ where: { id: creation.tenantId } }),
      ).toBe(0);
      expect(
        await fixture.auditEvent.count({
          where: { tenantId: creation.tenantId },
        }),
      ).toBe(0);
      expect(
        await fixture.role.count({ where: { tenantId: creation.tenantId } }),
      ).toBe(0);
      expect(
        await fixture.membership.count({
          where: { tenantId: creation.tenantId },
        }),
      ).toBe(0);
    },
  );
});
