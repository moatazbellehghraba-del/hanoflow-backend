import { isIP } from 'node:net';
import {
  Injectable,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import type {
  IssuedSession,
  SessionExchangeExpectation,
} from '../sessions/sessions.service.js';
import type { SessionClientKind } from '../sessions/session.policy.js';

export interface AuthTransport {
  readonly client: SessionClientKind;
  readonly access?: string;
  readonly refresh?: string;
  readonly ip: string;
}
const bad = () =>
  new BadRequestException({
    code: 'INVALID_REQUEST',
    message: 'Invalid authentication request',
  });
const token = (value: string, prefix: string) =>
  value.length === 47 &&
  value.startsWith(prefix) &&
  /^[A-Za-z0-9_-]{43}$/.test(value.slice(4)) &&
  Buffer.from(value.slice(4), 'base64url').toString('base64url') ===
    value.slice(4);

@Injectable()
export class AuthTransportService {
  readonly http: boolean;
  readonly origins: readonly string[];
  readonly api: URL;
  readonly accessName: string;
  readonly refreshName: string;
  constructor(config: ConfigService) {
    this.http = config.getOrThrow<boolean>('AUTH_DEV_ALLOW_HTTP');
    this.api = new URL(config.getOrThrow<string>('AUTH_PUBLIC_API_ORIGIN'));
    this.origins = Object.freeze(
      config.getOrThrow<string>('AUTH_ALLOWED_BROWSER_ORIGINS').split(','),
    );
    this.accessName = this.http ? 'hf_dev_access' : '__Host-hf-access';
    this.refreshName = this.http ? 'hf_dev_refresh' : '__Host-hf-refresh';
  }
  private header(req: Request, name: string): string | undefined {
    if (
      req.rawHeaders.filter(
        (_, i) => i % 2 === 0 && req.rawHeaders[i]?.toLowerCase() === name,
      ).length > 1
    )
      throw bad();
    const value = req.headers[name];
    if (Array.isArray(value)) throw bad();
    return value;
  }
  parse(req: Request, mutation = false): AuthTransport {
    const mode = this.header(req, 'x-hanoflow-client');
    if (mode !== 'browser' && mode !== 'native') throw bad();
    const cookie = this.header(req, 'cookie');
    const bearer = this.header(req, 'authorization');
    const origin = this.header(req, 'origin');
    if (this.header(req, 'host') !== this.api.host) throw bad();
    if (
      mutation &&
      (!req.body || typeof req.body !== 'object' || Array.isArray(req.body))
    )
      throw bad();
    if (!req.secure) {
      const address = req.socket.localAddress;
      if (
        !this.http ||
        !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address ?? '') ||
        req.socket.localPort !== Number(this.api.port) ||
        this.header(req, 'host') !== this.api.host
      )
        throw bad();
    }
    if (
      Object.keys(req.query).some((key) =>
        /token|credential|password|authorization/i.test(key),
      )
    )
      throw bad();
    const address = req.ip ?? req.socket.remoteAddress ?? '';
    const normalized =
      address.startsWith('::ffff:') && isIP(address.slice(7)) === 4
        ? address.slice(7)
        : address;
    if (!isIP(normalized)) throw bad();
    const canonical =
      isIP(normalized) === 6
        ? new URL('http://[' + normalized + ']').hostname.toLowerCase()
        : normalized;
    const mapped = /^\[::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})\]$/.exec(
      canonical,
    );
    const ip =
      mapped && mapped[1] && mapped[2]
        ? [
            parseInt(mapped[1], 16) >> 8,
            parseInt(mapped[1], 16) & 255,
            parseInt(mapped[2], 16) >> 8,
            parseInt(mapped[2], 16) & 255,
          ].join('.')
        : canonical;
    if (mode === 'native') {
      if (
        cookie !== undefined ||
        origin !== undefined ||
        Object.keys(req.headers).some((key) => key.startsWith('sec-fetch-'))
      )
        throw bad();
      if (
        mutation &&
        this.header(req, 'content-type')
          ?.split(';')[0]
          ?.trim()
          .toLowerCase() !== 'application/json'
      )
        throw bad();
      if (
        bearer !== undefined &&
        (!bearer.startsWith('Bearer ') || !token(bearer.slice(7), 'hfa_'))
      )
        throw bad();
      return Object.freeze({ client: 'MOBILE', access: bearer?.slice(7), ip });
    }
    if (bearer !== undefined) throw bad();
    if (origin !== undefined && !this.origins.includes(origin))
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Request origin rejected',
      });
    if (
      mutation &&
      (origin === undefined ||
        this.header(req, 'x-hanoflow-csrf') !== '1' ||
        this.header(req, 'content-type')
          ?.split(';')[0]
          ?.trim()
          .toLowerCase() !== 'application/json')
    )
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Request origin or CSRF proof rejected',
      });
    if (cookie && Buffer.byteLength(cookie) > 4096) throw bad();
    const values = new Map<string, string>();
    for (const part of (cookie ?? '').split(';')) {
      const at = part.indexOf('=');
      if (at < 0) continue;
      const key = part.slice(0, at).trim();
      if (
        ![
          'hf_dev_access',
          'hf_dev_refresh',
          '__Host-hf-access',
          '__Host-hf-refresh',
        ].includes(key)
      )
        continue;
      if (values.has(key) || ![this.accessName, this.refreshName].includes(key))
        throw bad();
      values.set(key, part.slice(at + 1).trim());
    }
    const access = values.get(this.accessName),
      refresh = values.get(this.refreshName);
    if (
      (access !== undefined && !token(access, 'hfa_')) ||
      (refresh !== undefined && !token(refresh, 'hfr_'))
    )
      throw bad();
    return Object.freeze({ client: 'BROWSER', access, refresh, ip });
  }
  refresh(
    req: Request,
    transport: AuthTransport,
    body: { refreshToken?: string },
  ): string | undefined {
    if (transport.client === 'BROWSER') {
      if (body.refreshToken !== undefined) throw bad();
      return transport.refresh;
    }
    const raw = body.refreshToken;
    if (raw !== undefined && !token(raw, 'hfr_')) throw bad();
    return raw;
  }
  expectation(
    req: Request,
    transport: AuthTransport,
  ): SessionExchangeExpectation {
    const tenant = this.header(req, 'x-hanoflow-expected-tenant');
    const version = this.header(req, 'x-hanoflow-context-version');
    if (
      !tenant ||
      (tenant !== 'identity' &&
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          tenant,
        )) ||
      !version ||
      !/^[1-9]\d{0,9}$/.test(version) ||
      Number(version) > 2147483647
    )
      throw bad();
    return {
      client: transport.client,
      tenant,
      contextVersion: Number(version),
    };
  }
  deliver(res: Response, transport: AuthTransport, result: IssuedSession) {
    res.setHeader('Cache-Control', 'no-store');
    const safe = {
      sessionId: result.sessionId,
      accessExpiresAt: result.accessExpiresAt,
      refreshExpiresAt: result.refreshExpiresAt,
    };
    if (transport.client === 'MOBILE')
      return {
        ...safe,
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
      };
    const options = {
      httpOnly: true,
      secure: !this.http,
      sameSite: 'lax' as const,
      path: '/',
    };
    res.cookie(this.accessName, result.accessToken, {
      ...options,
      expires: result.accessExpiresAt,
    });
    res.cookie(this.refreshName, result.refreshToken, {
      ...options,
      expires: result.refreshExpiresAt,
    });
    return safe;
  }
  clear(res: Response): void {
    const options = {
      httpOnly: true,
      secure: !this.http,
      sameSite: 'lax' as const,
      path: '/',
    };
    res.clearCookie(this.accessName, options);
    res.clearCookie(this.refreshName, options);
  }
}
