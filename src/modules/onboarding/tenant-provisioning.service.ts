import type { Prisma } from '../../generated/prisma/client.js';
import type { TenantAuditWriter } from '../audit/tenant-audit.writer.js';
import type { RoleProvisioner } from '../authorization/role-provisioner.service.js';
import {
  ROLE_CODES,
  ROLE_MATRIX,
} from '../authorization/permission.catalog.js';

type Tx = Prisma.TransactionClient;
type Binding = Readonly<{
  tenantId: string;
  actorId: string;
  ownerId: string;
  correlationId: string;
  expiresAt: number;
}>;

export type ProvisioningIntent = Binding &
  (
    | Readonly<{ purpose: 'create_pending'; name: string; slug: string }>
    | Readonly<{ purpose: 'activate_first_owner' }>
  );

export type VerifyProvisioningProof = (
  proof: unknown,
) => ProvisioningIntent | undefined;

export class TenantProvisioningError extends Error {
  constructor() {
    super('Tenant provisioning unavailable');
    this.name = 'TenantProvisioningError';
  }
}

async function assertUnexpired(tx: Tx, expiresAt: number): Promise<void> {
  const [clock] = await tx.$queryRaw<Array<{ valid: boolean }>>`
    SELECT clock_timestamp() < ${new Date(expiresAt)}::timestamptz AS valid`;
  if (clock?.valid !== true) throw new TenantProvisioningError();
}

async function assertCatalog(tx: Tx, tenantId: string, allowEmpty: boolean) {
  const roles = await tx.role.findMany({
    where: { tenantId },
    select: {
      id: true,
      code: true,
      status: true,
      templateVersion: true,
      permissions: { select: { permissionCode: true, scope: true } },
    },
  });
  if (allowEmpty && roles.length === 0) return;
  if (
    roles.length !== ROLE_CODES.length ||
    !ROLE_CODES.every((code) => {
      const role = roles.find((candidate) => candidate.code === code);
      return (
        role?.status === 'ACTIVE' &&
        role.templateVersion === 1 &&
        role.permissions.length === ROLE_MATRIX[code].length &&
        ROLE_MATRIX[code].every((permission) =>
          role.permissions.some(
            (mapping) =>
              mapping.scope === 'TENANT' &&
              mapping.permissionCode === permission,
          ),
        )
      );
    })
  )
    throw new TenantProvisioningError();
  return roles.find((role) => role.code === 'OWNER')?.id;
}

// Caller owns the transaction and must propagate failures to roll it back.
// This core has no Nest provider, route, fixture credentials or proof issuer.
export class TenantProvisioningService {
  constructor(
    private readonly verifyProof: VerifyProvisioningProof,
    private readonly provisioner: RoleProvisioner,
    private readonly audit: TenantAuditWriter,
  ) {}

  private async authorize<P extends ProvisioningIntent['purpose']>(
    tx: Tx,
    proof: unknown,
    purpose: P,
  ): Promise<Extract<ProvisioningIntent, { purpose: P }>>;
  private async authorize(
    tx: Tx,
    proof: unknown,
    purpose: ProvisioningIntent['purpose'],
  ): Promise<ProvisioningIntent> {
    const binding = this.verifyProof(proof);
    if (
      binding?.purpose !== purpose ||
      binding.actorId !== binding.ownerId ||
      !Number.isSafeInteger(binding.expiresAt) ||
      !Number.isFinite(new Date(binding.expiresAt).getTime())
    )
      throw new TenantProvisioningError();

    const [identity] = await tx.$queryRaw<Array<{ safe: boolean }>>`
      SELECT current_database()='hanoflow_test' AND current_user='hanoflow_test_fixture'
        AND session_user=current_user
        AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication)
        AND NOT has_database_privilege(current_user,'hanoflow','CONNECT')
        AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member=r.oid)
        AND NOT EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname IN ('public','hf_security') AND c.relowner=r.oid) AS safe
      FROM pg_roles r WHERE r.rolname=current_user`;
    if (identity?.safe !== true) throw new TenantProvisioningError();
    await tx.$executeRaw`SET LOCAL lock_timeout='750ms'`;
    await assertUnexpired(tx, binding.expiresAt);
    return binding;
  }

  async createPendingIn(tx: Tx, authorizedIntent: unknown): Promise<string> {
    const intent = await this.authorize(tx, authorizedIntent, 'create_pending');
    const { tenantId, actorId, name, slug, correlationId } = intent;
    if (
      name !== name.trim() ||
      name.length < 1 ||
      name.length > 200 ||
      /[\p{Cc}]/u.test(name) ||
      slug.length > 100 ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
    )
      throw new TenantProvisioningError();

    const { id } = await tx.tenant.create({
      data: { id: tenantId, name, slug, status: 'PENDING' },
      select: { id: true },
    });
    await assertUnexpired(tx, intent.expiresAt);
    await this.audit.write(tx, {
      kind: 'onboarding_started',
      userId: actorId,
      tenantId: id,
      targetId: id,
      correlationId,
    });
    return id;
  }

  async activateFirstOwnerIn(
    tx: Tx,
    authorizedIntent: unknown,
  ): Promise<string> {
    const intent = await this.authorize(
      tx,
      authorizedIntent,
      'activate_first_owner',
    );
    const { tenantId, ownerId, actorId, correlationId } = intent;
    const [owner] = await tx.$queryRaw<Array<{ eligible: boolean }>>`
      SELECT (status='ACTIVE' AND "emailVerifiedAt" IS NOT NULL) AS eligible
      FROM public."User" WHERE id=${ownerId}::uuid FOR UPDATE`;
    if (owner?.eligible !== true) throw new TenantProvisioningError();

    const [tenant] = await tx.$queryRaw<Array<{ pending: boolean }>>`
      SELECT status='PENDING' AS pending
      FROM public."Tenant" WHERE id=${tenantId}::uuid FOR UPDATE`;
    if (tenant?.pending !== true) throw new TenantProvisioningError();
    await assertUnexpired(tx, intent.expiresAt);
    if (
      await tx.membership.findFirst({
        where: { tenantId },
        select: { id: true },
      })
    )
      throw new TenantProvisioningError();

    await assertCatalog(tx, tenantId, true);
    await this.provisioner.provisionIn(tx, tenantId, correlationId);
    const roleId = await assertCatalog(tx, tenantId, false);
    if (!roleId) throw new TenantProvisioningError();

    const { id: membershipId } = await tx.membership.create({
      data: { tenantId, userId: ownerId, status: 'ACTIVE' },
      select: { id: true },
    });
    await tx.membershipRole.create({
      data: { tenantId, membershipId, roleId, grantedByUserId: null },
      select: { id: true },
    });
    await this.audit.write(tx, {
      kind: 'role_assigned',
      userId: null,
      tenantId,
      targetId: membershipId,
      correlationId,
      role: 'OWNER',
    });
    const [activated] = await tx.$queryRaw<Array<{ id: string }>>`
      UPDATE public."Tenant" AS t SET status='ACTIVE', "updatedAt"=clock_timestamp()
      WHERE t.id=${tenantId}::uuid AND t.status='PENDING'
        AND clock_timestamp() < ${new Date(intent.expiresAt)}::timestamptz
        AND EXISTS (
          SELECT FROM public."Membership" m
          JOIN public."User" u ON u.id=m."userId"
          JOIN public."MembershipRole" mr ON (mr."tenantId",mr."membershipId")=(m."tenantId",m.id)
          JOIN public."Role" r ON (r."tenantId",r.id)=(mr."tenantId",mr."roleId")
          JOIN public."RolePermission" rp ON (rp."tenantId",rp."roleId")=(r."tenantId",r.id)
          WHERE m."tenantId"=t.id AND m.id=${membershipId}::uuid AND u.id=${ownerId}::uuid
            AND u.status='ACTIVE' AND u."emailVerifiedAt" IS NOT NULL AND m.status='ACTIVE'
            AND mr."removedAt" IS NULL AND r.code='OWNER' AND r.status='ACTIVE'
            AND r."templateVersion"=1 AND rp.scope='TENANT'
            AND rp."permissionCode"='tenant.ownership.manage'
        )
      RETURNING t.id`;
    if (!activated) throw new TenantProvisioningError();
    await this.audit.write(tx, {
      kind: 'activated',
      userId: actorId,
      tenantId,
      targetId: tenantId,
      correlationId,
    });
    return activated.id;
  }
}
