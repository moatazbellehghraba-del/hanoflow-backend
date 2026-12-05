import './setup-database-env.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../src/generated/prisma/client.js';
import { createFixtureClient } from './helpers/database-fixture.js';
import { getTestDatabaseUrl } from './helpers/database-target.js';

type Tx = Prisma.TransactionClient;
type Invitation = Prisma.TenantInvitationUncheckedCreateInput;

const rollback = new Error('Roll back invitation fixtures');
const lifetime = 72 * 60 * 60 * 1000;
function atOffset(date: Date, ms: number): Date {
  return new Date(date.getTime() + ms);
}

describe('Tenant invitation persistence and default-deny RLS', () => {
  let fixture: PrismaClient;
  let runtime: PrismaClient;

  beforeAll(async () => {
    fixture = await createFixtureClient();
    runtime = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: getTestDatabaseUrl(process.env),
        max: 1,
        connectionTimeoutMillis: 2000,
        statement_timeout: 2000,
        query_timeout: 3000,
      }),
    });
  });

  afterAll(async () => {
    await runtime?.$disconnect();
    await fixture?.$disconnect();
  });

  async function seed(tx: Tx) {
    const first = await tx.tenant.create({
      data: { name: 'Invitation fixtures', slug: randomUUID() },
    });
    const other = await tx.tenant.create({
      data: { name: 'Other invitation fixtures', slug: randomUUID() },
    });
    const issuerEmail = randomUUID() + '@example.test';
    const recipientEmail = randomUUID() + '@example.test';
    const issuer = await tx.user.create({
      data: { email: issuerEmail, canonicalEmail: issuerEmail },
    });
    const recipient = await tx.user.create({
      data: { email: recipientEmail, canonicalEmail: recipientEmail },
    });
    const member = await tx.membership.create({
      data: { tenantId: first.id, userId: issuer.id },
    });
    const target = await tx.membership.create({
      data: { tenantId: first.id, userId: recipient.id },
    });
    const foreign = await tx.membership.create({
      data: { tenantId: other.id, userId: issuer.id },
    });
    await tx.role.create({
      data: { tenantId: first.id, code: 'ADMIN', name: 'Administrator' },
    });
    await tx.role.create({
      data: { tenantId: other.id, code: 'COURIER', name: 'Courier' },
    });
    const [clock] = await tx.$queryRaw<
      Array<{ now: Date }>
    >`SELECT clock_timestamp() AS now`;
    if (!clock) throw new Error('Missing database clock');
    const issuedAt = atOffset(clock.now, -60_000);
    const draft: Invitation = {
      tenantId: first.id,
      kind: 'MEMBER',
      roleCode: 'ADMIN',
      recipientCanonicalEmail: recipientEmail,
      tokenDigest: randomBytes(32),
      issuedByMembershipId: member.id,
      issuedByUserId: issuer.id,
      issuedAt,
      expiresAt: atOffset(issuedAt, lifetime),
    };
    return { draft, target, foreign, now: clock.now, recipient, other };
  }

  type Seed = Awaited<ReturnType<typeof seed>>;
  function scenario(work: (tx: Tx, data: Seed) => Promise<void>) {
    return fixture.$transaction(
      async (tx) => {
        await work(tx, await seed(tx));
        throw rollback;
      },
      { maxWait: 1000, timeout: 5000 },
    );
  }

  it('persists an ADMIN invitation and its terminal metadata through fixture-only access', async () => {
    await expect(
      scenario(async (tx, { draft, target, now }) => {
        const created = await tx.tenantInvitation.create({ data: draft });
        expect(created).toMatchObject({
          status: 'PENDING',
          roleCode: 'ADMIN',
          tenantId: draft.tenantId,
        });
        expect(Buffer.from(created.tokenDigest)).toEqual(draft.tokenDigest);
        expect(created.expiresAt.getTime() - created.issuedAt.getTime()).toBe(
          lifetime,
        );
        const changed = await tx.tenantInvitation.update({
          where: { id: created.id },
          data: {
            status: 'ACCEPTED',
            acceptedAt: now,
            acceptedMembershipId: target.id,
          },
        });
        expect(changed).toMatchObject({
          status: 'ACCEPTED',
          acceptedMembershipId: target.id,
        });
      }),
    ).rejects.toBe(rollback);
  });

  const invalidDrafts: Array<
    [string, (data: Seed) => Partial<Invitation>, string]
  > = [
    [
      'an unrecognized invitation kind',
      () => ({ kind: 'UNSUPPORTED' as Invitation['kind'] }),
      'kind',
    ],
    [
      'initial owner without a platform issuer',
      () => ({ kind: 'INITIAL_OWNER', roleCode: null }),
      'TenantInvitation_kind_role_check',
    ],
    [
      'member without a role',
      () => ({ roleCode: null }),
      'TenantInvitation_kind_role_check',
    ],
    [
      'invalid digest length',
      () => ({ tokenDigest: randomBytes(31) }),
      'TenantInvitation_digest_check',
    ],
    [
      'noncanonical recipient',
      () => ({ recipientCanonicalEmail: '\tÉXAMPLE@example.test' }),
      'TenantInvitation_email_check',
    ],
    [
      'a lifetime other than 72 hours',
      ({ now }) => ({ expiresAt: now }),
      'TenantInvitation_expiry_check',
    ],
    [
      'cross-tenant role',
      () => ({ roleCode: 'COURIER' }),
      'TenantInvitation_tenantId_roleCode_fkey',
    ],
    [
      'cross-tenant issuer',
      ({ foreign }) => ({ issuedByMembershipId: foreign.id }),
      'TenantInvitation_issuer_fkey',
    ],
    [
      'issuer identity mismatch',
      ({ recipient }) => ({ issuedByUserId: recipient.id }),
      'TenantInvitation_issuer_fkey',
    ],
    [
      'terminal insertion',
      () => ({ status: 'REVOKED' }),
      'Invitation must start pending',
    ],
  ];

  it.each(invalidDrafts)('rejects %s', async (_name, change, message) => {
    await expect(
      scenario(async (tx, data) => {
        await tx.tenantInvitation.create({
          data: { ...data.draft, ...change(data) },
        });
      }),
    ).rejects.toThrow(message);
  });

  it.each([
    ['recipient', () => ({ tokenDigest: randomBytes(32) })],
    [
      'digest',
      () => ({ recipientCanonicalEmail: randomUUID() + '@example.test' }),
    ],
  ] as const)('rejects a duplicate pending %s', async (_name, changes) => {
    await expect(
      scenario(async (tx, { draft }) => {
        await tx.tenantInvitation.create({ data: draft });
        await tx.tenantInvitation.create({ data: { ...draft, ...changes() } });
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rejects acceptance metadata for a membership in a different tenant', async () => {
    await expect(
      scenario(async (tx, { draft, foreign, now }) => {
        const row = await tx.tenantInvitation.create({ data: draft });
        await tx.tenantInvitation.update({
          where: { id: row.id },
          data: {
            status: 'ACCEPTED',
            acceptedAt: now,
            acceptedMembershipId: foreign.id,
          },
        });
      }),
    ).rejects.toThrow('TenantInvitation_recipient_fkey');
  });

  it('requires a matching membership and user for revocation attribution', async () => {
    await expect(
      scenario(async (tx, { draft, now, target }) => {
        const row = await tx.tenantInvitation.create({ data: draft });
        await tx.tenantInvitation.update({
          where: { id: row.id },
          data: {
            status: 'REVOKED',
            revokedAt: now,
            revokedByMembershipId: target.id,
            revokedByUserId: draft.issuedByUserId,
          },
        });
      }),
    ).rejects.toThrow('TenantInvitation_revoker_fkey');
  });

  it('rejects terminal state without its complete disposition', async () => {
    await expect(
      scenario(async (tx, { draft, now }) => {
        const row = await tx.tenantInvitation.create({ data: draft });
        await tx.tenantInvitation.update({
          where: { id: row.id },
          data: { status: 'ACCEPTED', acceptedAt: now },
        });
      }),
    ).rejects.toThrow('TenantInvitation_disposition_check');
  });

  it('rejects edits to immutable invitation fields', async () => {
    await expect(
      scenario(async (tx, { draft }) => {
        const row = await tx.tenantInvitation.create({ data: draft });
        await tx.tenantInvitation.update({
          where: { id: row.id },
          data: { tokenDigest: randomBytes(32) },
        });
      }),
    ).rejects.toThrow('Invalid invitation change');
  });

  it('rejects reopening a terminal invitation', async () => {
    await expect(
      scenario(async (tx, { draft, target, now }) => {
        const row = await tx.tenantInvitation.create({ data: draft });
        await tx.tenantInvitation.update({
          where: { id: row.id },
          data: {
            status: 'ACCEPTED',
            acceptedAt: now,
            acceptedMembershipId: target.id,
          },
        });
        await tx.tenantInvitation.update({
          where: { id: row.id },
          data: {
            status: 'PENDING',
            acceptedAt: null,
            acceptedMembershipId: null,
          },
        });
      }),
    ).rejects.toThrow('Invalid invitation change');
  });

  it('rejects premature expiration', async () => {
    await expect(
      scenario(async (tx, { draft, now }) => {
        const row = await tx.tenantInvitation.create({ data: draft });
        await tx.tenantInvitation.update({
          where: { id: row.id },
          data: { status: 'EXPIRED', expiredAt: now },
        });
      }),
    ).rejects.toThrow('Invalid invitation transition time');
  });

  it('checks wall-clock expiry inside an already-open transaction', async () => {
    await expect(
      scenario(async (tx, { draft, target }) => {
        const [clock] = await tx.$queryRaw<
          Array<{ before: Date; deadline: Date }>
        >`
        SELECT date_trunc('milliseconds',clock_timestamp()) AS before,
          date_trunc('milliseconds',clock_timestamp()) + interval '250 milliseconds' AS deadline`;
        if (!clock) throw new Error('Missing database clock');
        const row = await tx.tenantInvitation.create({
          data: {
            ...draft,
            expiresAt: clock.deadline,
            issuedAt: atOffset(clock.deadline, -lifetime),
          },
        });
        await tx.$executeRaw`SELECT pg_sleep(0.3)`;
        await tx.tenantInvitation.update({
          where: { id: row.id },
          data: {
            status: 'ACCEPTED',
            acceptedAt: clock.before,
            acceptedMembershipId: target.id,
          },
        });
      }),
    ).rejects.toThrow('Invalid invitation transition time');
  });

  async function replace(tx: Tx, { draft, now }: Seed) {
    const prior = await tx.tenantInvitation.create({ data: draft });
    await tx.tenantInvitation.update({
      where: { id: prior.id },
      data: {
        status: 'REVOKED',
        revokedAt: now,
        revokedByMembershipId: draft.issuedByMembershipId,
        revokedByUserId: draft.issuedByUserId,
      },
    });
    return {
      ...draft,
      tokenDigest: randomBytes(32),
      replacesId: prior.id,
      issuedAt: now,
      expiresAt: atOffset(now, lifetime),
    };
  }

  it('retains a same-recipient replacement and rejects a second successor', async () => {
    await expect(
      scenario(async (tx, data) => {
        const draft = await replace(tx, data);
        const next = await tx.tenantInvitation.create({ data: draft });
        expect(next.replacesId).toBe(draft.replacesId);
        await tx.tenantInvitation.update({
          where: { id: next.id },
          data: {
            status: 'REVOKED',
            revokedAt: data.now,
            revokedByMembershipId: draft.issuedByMembershipId,
            revokedByUserId: draft.issuedByUserId,
          },
        });
        await tx.tenantInvitation.create({
          data: { ...draft, tokenDigest: randomBytes(32) },
        });
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rejects a replacement for a different recipient', async () => {
    await expect(
      scenario(async (tx, data) => {
        const draft = await replace(tx, data);
        await tx.tenantInvitation.create({
          data: { ...draft, recipientCanonicalEmail: 'other@example.test' },
        });
      }),
    ).rejects.toThrow('Invalid invitation predecessor');
  });

  it('rejects a replacement of a still-pending invitation', async () => {
    await expect(
      scenario(async (tx, { draft, now }) => {
        const prior = await tx.tenantInvitation.create({ data: draft });
        await tx.tenantInvitation.create({
          data: {
            ...draft,
            tokenDigest: randomBytes(32),
            replacesId: prior.id,
            issuedAt: now,
            expiresAt: atOffset(now, lifetime),
          },
        });
      }),
    ).rejects.toThrow('Invalid invitation predecessor');
  });

  it('denies actual runtime access and leaves table ownership and FORCE RLS in place', async () => {
    const metadata = await runtime.$queryRaw<Array<{ safe: boolean }>>`
      SELECT current_user='hanoflow_runtime' AND session_user=current_user
        AND relrowsecurity AND relforcerowsecurity
        AND relowner='hanoflow_migrator'::regrole
        AND NOT has_table_privilege(current_user,oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
        AND NOT has_any_column_privilege(current_user,oid,'SELECT,INSERT,UPDATE,REFERENCES') AS safe
      FROM pg_class WHERE oid='public."TenantInvitation"'::regclass`;
    expect(metadata).toEqual([{ safe: true }]);
    await expect(
      runtime.$queryRaw`SELECT id FROM public."TenantInvitation"`,
    ).rejects.toThrow('permission denied for table TenantInvitation');
  });
});
