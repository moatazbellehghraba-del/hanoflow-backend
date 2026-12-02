import { randomBytes, randomInt } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import {
  Injectable,
  UnauthorizedException,
  ServiceUnavailableException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { sessionLookup } from '../../infrastructure/database/database-context.js';
import { AuthRateService } from '../../infrastructure/redis/auth-rate.service.js';
import {
  SessionsService,
  type SessionValidation,
  type IssuedSession,
  type SessionExchangeExpectation,
} from '../sessions/sessions.service.js';
import { PasswordHasher } from '../identity/passwords/password-hasher.service.js';
import { inspectPasswordHash } from '../identity/passwords/password-hash-format.js';
import { AuthorizationService } from '../authorization/authorization.service.js';
import type { SessionClientKind } from '../sessions/session.policy.js';

type Tx = Prisma.TransactionClient;
type Valid = Extract<SessionValidation, { status: 'valid' }>;
interface Snapshot {
  userId: string;
  passwordHash: string;
  passwordChangedAt: Date;
  updatedAt: Date;
  status: string;
  emailVerifiedAt: Date | null;
}
interface Proof {
  readonly sessionId: string;
  readonly scope: 'IDENTITY' | 'TENANT';
  readonly contextVersion: number;
}
const invalid = () =>
  new UnauthorizedException({
    code: 'UNAUTHENTICATED',
    message: 'Invalid credentials',
  });
const unavailable = () =>
  new ServiceUnavailableException({
    code: 'SERVICE_UNAVAILABLE',
    message: 'Authentication temporarily unavailable',
  });
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class AuthService implements OnModuleInit {
  private dummy = '';
  private pendingLogins = 0;
  private readonly proofs = new WeakMap<
    object,
    { raw: string; client: SessionClientKind }
  >();
  private readonly requests = new WeakMap<object, Proof>();
  constructor(
    private readonly db: PrismaService,
    private readonly sessions: SessionsService,
    private readonly hasher: PasswordHasher,
    private readonly rate: AuthRateService,
    private readonly authorization: AuthorizationService,
  ) {}
  async onModuleInit(): Promise<void> {
    this.dummy = await this.hasher.hash(randomBytes(48).toString('base64url'));
  }
  private async transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      await this.db.verifyIdentity();
      return await this.db.$transaction(
        async (tx) => {
          await tx.$executeRaw`SET LOCAL lock_timeout='750ms'`;
          return work(tx);
        },
        { isolationLevel: 'ReadCommitted', maxWait: 1000, timeout: 5000 },
      );
    } catch (e) {
      if (e instanceof UnauthorizedException || e instanceof NotFoundException)
        throw e;
      throw unavailable();
    }
  }
  private async lookupContext(tx: Tx, email: string, id = ''): Promise<void> {
    await tx.$queryRaw`SELECT set_config('app.access_path','auth_lookup',true),set_config('app.login_email',${email},true),set_config('app.login_user_id',${id},true),set_config('app.user_id',${id},true),set_config('app.tenant_id','',true),set_config('app.membership_id','',true),set_config('app.session_id','',true),set_config('app.token_digest','',true)`;
  }
  private async snapshot(
    tx: Tx,
    email: string,
    locked = false,
    id?: string,
  ): Promise<Snapshot | undefined> {
    await this.lookupContext(tx, email, id);
    let selected = id;
    if (!selected) {
      const rows = await tx.$queryRaw<
        Array<{ id: string | null }>
      >`SELECT hf_security.find_login_user_id(${email}::text) id`;
      selected = rows[0]?.id ?? undefined;
    }
    if (!selected) return undefined;
    await this.lookupContext(tx, email, selected);
    const user = locked
      ? (
          await tx.$queryRaw<
            Array<{ id: string; status: string; emailVerifiedAt: Date | null }>
          >`SELECT id,status::text,"emailVerifiedAt" FROM public."User" WHERE id=${selected}::uuid FOR UPDATE`
        )[0]
      : await tx.user.findUnique({
          where: { id: selected },
          select: { id: true, status: true, emailVerifiedAt: true },
        });
    if (!user) return undefined;
    const credential = locked
      ? (
          await tx.$queryRaw<
            Array<{
              userId: string;
              passwordHash: string;
              passwordChangedAt: Date;
              updatedAt: Date;
            }>
          >`SELECT "userId","passwordHash","passwordChangedAt","updatedAt" FROM public."PasswordCredential" WHERE "userId"=${selected}::uuid FOR SHARE`
        )[0]
      : await tx.passwordCredential.findUnique({
          where: { userId: selected },
          select: {
            userId: true,
            passwordHash: true,
            passwordChangedAt: true,
            updatedAt: true,
          },
        });
    return credential
      ? {
          ...credential,
          status: user.status,
          emailVerifiedAt: user.emailVerifiedAt,
        }
      : undefined;
  }
  async login(
    email: string,
    password: string,
    client: SessionClientKind,
    ip: string,
    correlation: string,
    signal?: AbortSignal,
  ): Promise<IssuedSession> {
    await this.rate.admit('login-ip-short', ip);
    await this.rate.admit('login-ip-long', ip);
    // At most the existing one-active/two-waiting password capacity can retain
    // login state or a failure-delay timer. No separate unbounded timer queue.
    if (this.pendingLogins >= 3) throw unavailable();
    this.pendingLogins++;
    const started = performance.now();
    let failed = true;
    try {
      if (signal?.aborted) throw invalid();
      const rows = await this.transaction(
        (tx) =>
          tx.$queryRaw<
            Array<{ email: string }>
          >`SELECT lower(btrim(${email}::text,${' \t\n\r\f\v'}::text) COLLATE "pg_unicode_fast") AS email`,
      );
      const canonical = rows[0]?.email;
      if (
        !canonical ||
        Array.from(canonical).length > 254 ||
        Buffer.byteLength(canonical) > 1016
      )
        throw invalid();
      await this.rate.admit('login-account', canonical);
      await this.rate.admit('login-pair', ip + '\0' + canonical);
      const before = await this.transaction((tx) =>
        this.snapshot(tx, canonical),
      );
      const supported =
        before &&
        inspectPasswordHash(before.passwordHash).status === 'supported';
      const checked = await this.hasher.verify(
        password,
        supported ? before.passwordHash : this.dummy,
      );
      if (
        !before ||
        !supported ||
        checked.status !== 'match' ||
        signal?.aborted
      )
        throw invalid();
      const issued = await this.transaction(async (tx) => {
        const current = await this.snapshot(tx, canonical, true, before.userId);
        if (
          !current ||
          current.status !== 'ACTIVE' ||
          current.emailVerifiedAt === null ||
          current.passwordHash !== before.passwordHash ||
          current.updatedAt.getTime() !== before.updatedAt.getTime() ||
          current.passwordChangedAt.getTime() !==
            before.passwordChangedAt.getTime()
        )
          throw invalid();
        // This private call site is reached only after actual verification and
        // locked exact-snapshot validation. A selector UUID is never proof.
        await sessionLookup(tx);
        const result = await this.sessions.establishIn(
          tx,
          { userId: current.userId },
          client,
          correlation,
        );
        if (result.status !== 'issued') throw invalid();
        return result;
      });
      failed = false;
      return issued;
    } catch (e) {
      if (
        e instanceof UnauthorizedException ||
        e instanceof ServiceUnavailableException ||
        (e instanceof Error && 'getStatus' in e)
      )
        throw e;
      throw unavailable();
    } finally {
      try {
        if (failed && !signal?.aborted) {
          const remaining = 250 + randomInt(26) - (performance.now() - started);
          if (remaining > 0)
            await delay(remaining, undefined, { signal }).catch(
              () => undefined,
            );
        }
      } finally {
        this.pendingLogins--;
      }
    }
  }
  private async validIn(
    tx: Tx,
    raw: string,
    client: SessionClientKind,
    write = false,
  ): Promise<Valid> {
    const valid = await this.sessions.validateAccessIn(tx, raw, false, write);
    if (valid.status !== 'valid') throw invalid();
    const session = await tx.session.findUnique({
      where: { id: valid.sessionId },
      select: { client: true },
    });
    if (session?.client !== client) throw invalid();
    return valid;
  }
  async authenticate(
    raw: string,
    client: SessionClientKind,
    ip: string,
    protective = false,
  ): Promise<Proof> {
    await this.rate.admit(protective ? 'revoke-ip' : 'read-ip', ip, true);
    const valid = await this.transaction((tx) => this.validIn(tx, raw, client));
    await this.rate.admit(
      protective ? 'revoke-session' : 'read-session',
      valid.sessionId,
      true,
    );
    const proof = Object.freeze({
      sessionId: valid.sessionId,
      scope: valid.scope,
      contextVersion: valid.contextVersion,
    });
    this.proofs.set(proof, { raw, client });
    return proof;
  }
  bind(request: object, proof: Proof): void {
    if (!this.proofs.has(proof)) throw invalid();
    this.requests.set(request, proof);
  }
  requestProof(request: object): Proof {
    const proof = this.requests.get(request);
    if (!proof) throw invalid();
    return proof;
  }
  private credential(proof: unknown) {
    if (!proof || typeof proof !== 'object') throw invalid();
    const p = this.proofs.get(proof);
    if (!p) throw invalid();
    return p;
  }
  async me(proof: unknown) {
    const p = this.credential(proof);
    return this.transaction(async (tx) => {
      const valid = await this.validIn(tx, p.raw, p.client);
      const user = await tx.user.findUnique({
        where: { id: valid.userId },
        select: { id: true, status: true, emailVerifiedAt: true },
      });
      const session = await tx.session.findUnique({
        where: { id: valid.sessionId },
        select: {
          id: true,
          client: true,
          scope: true,
          contextVersion: true,
          idleExpiresAt: true,
          absoluteExpiresAt: true,
        },
      });
      if (!user || !session) throw invalid();
      const context = valid.tenantId
        ? await this.authorization.resolveIn(tx, p.raw, valid.tenantId)
        : undefined;
      if (valid.scope === 'TENANT' && !context) throw invalid();
      const selectedTenant = context
        ? await tx.tenant.findUnique({
            where: { id: context.tenantId },
            select: { id: true, name: true, slug: true },
          })
        : null;
      return {
        user: {
          id: user.id,
          status: user.status,
          emailVerified: user.emailVerifiedAt !== null,
        },
        session,
        selectedTenant:
          context && selectedTenant
            ? {
                ...selectedTenant,
                membershipId: context.membershipId,
                permissions: context.permissions,
              }
            : null,
      };
    });
  }
  async memberships(proof: unknown, cursor?: string) {
    const p = this.credential(proof);
    if (cursor && !uuid.test(cursor))
      throw new BadRequestException('Invalid cursor');
    return this.transaction(async (tx) => {
      const valid = await this.validIn(tx, p.raw, p.client);
      await sessionLookup(tx);
      return tx.membership.findMany({
        where: {
          userId: valid.userId,
          status: 'ACTIVE',
          tenant: { status: 'ACTIVE' },
          ...(cursor ? { id: { gt: cursor } } : {}),
        },
        orderBy: { id: 'asc' },
        take: 50,
        select: {
          id: true,
          tenant: { select: { id: true, name: true, slug: true } },
        },
      });
    });
  }
  async activeSessions(proof: unknown) {
    const p = this.credential(proof);
    return this.transaction(async (tx) => {
      const valid = await this.validIn(tx, p.raw, p.client);
      const clock = await tx.$queryRaw<
        Array<{ now: Date }>
      >`SELECT date_trunc('milliseconds',clock_timestamp()) now`;
      const now = clock[0]?.now;
      if (!now) throw unavailable();
      return tx.session.findMany({
        where: {
          userId: valid.userId,
          revokedAt: null,
          idleExpiresAt: { gt: now },
          absoluteExpiresAt: { gt: now },
          OR: [
            { scope: 'IDENTITY' },
            {
              scope: 'TENANT',
              tenant: { status: 'ACTIVE' },
              membership: { status: 'ACTIVE' },
            },
          ],
        },
        orderBy: { id: 'asc' },
        take: 50,
        select: {
          id: true,
          client: true,
          scope: true,
          contextVersion: true,
          idleExpiresAt: true,
          absoluteExpiresAt: true,
        },
      });
    });
  }
  async revoke(
    proof: unknown,
    correlation: string,
    target?: string,
  ): Promise<void> {
    const p = this.credential(proof);
    const result = await this.sessionOperation(() =>
      this.sessions.revokeAuthenticated(p.raw, p.client, correlation, target),
    );
    if (result === 'invalid') throw invalid();
    if (result === 'not-found') throw new NotFoundException();
  }
  private async sessionOperation<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch {
      throw unavailable();
    }
  }
  async exchangeAdmission(
    raw: string,
    kind: 'refresh' | 'select',
    ip: string,
  ): Promise<void> {
    await this.rate.admit(kind === 'refresh' ? 'refresh-ip' : 'select-ip', ip);
    const sessionId = await this.sessionOperation(() =>
      this.sessions.locateForAdmission(raw, 'refresh'),
    );
    if (sessionId)
      await this.rate.admit(
        kind === 'refresh' ? 'refresh-session' : 'select-session',
        sessionId,
      );
  }
  async refresh(
    raw: string,
    expected: SessionExchangeExpectation,
    ip: string,
    correlation: string,
  ) {
    await this.exchangeAdmission(raw, 'refresh', ip);
    return this.sessionOperation(() =>
      this.sessions.refresh(raw, correlation, expected),
    );
  }
  async select(
    access: string,
    refresh: string,
    tenant: string,
    expected: SessionExchangeExpectation,
    ip: string,
    correlation: string,
  ) {
    await this.exchangeAdmission(refresh, 'select', ip);
    return this.sessionOperation(() =>
      this.sessions.selectTenant(
        access,
        refresh,
        tenant,
        correlation,
        expected,
      ),
    );
  }

  async logout(
    access: string | undefined,
    refresh: string | undefined,
    client: SessionClientKind,
    ip: string,
    correlation: string,
  ): Promise<void> {
    await this.rate.admit('revoke-ip', ip, true);
    const a = access
      ? await this.sessionOperation(() =>
          this.sessions.locateForAdmission(access, 'access'),
        )
      : undefined;
    const r = refresh
      ? await this.sessionOperation(() =>
          this.sessions.locateForAdmission(refresh, 'refresh'),
        )
      : undefined;
    if (access && refresh && (!a || !r || a !== r)) throw invalid();
    const id = a ?? r;
    if (id) await this.rate.admit('revoke-session', id, true);
    const result = await this.sessionOperation(() =>
      this.sessions.logoutCredentials(access, refresh, client, correlation),
    );
    if (result === 'invalid') throw invalid();
  }
}
