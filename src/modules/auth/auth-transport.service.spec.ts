import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { Controller, Get, Req, Res } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { Request, Response } from 'express';
import { Server } from 'node:http';
import request from 'supertest';
import { AuthTransportService } from './auth-transport.service.js';
import { authConfiguration } from '../../config/auth.config.js';
const isHttpServer = (value: unknown): value is Server =>
  value instanceof Server;
const credentials = {
  status: 'issued' as const,
  sessionId: 'fixture-session',
  accessToken: 'hfa_' + randomBytes(32).toString('base64url'),
  refreshToken: 'hfr_' + randomBytes(32).toString('base64url'),
  accessExpiresAt: new Date(Date.now() + 600000),
  refreshExpiresAt: new Date(Date.now() + 1800000),
};
// Test-only cookie-formatting controller; no application routes or data clients.
@Controller('transport-unit')
class CookieController {
  constructor(private readonly transport: AuthTransportService) {}
  @Get('browser') browser(@Res({ passthrough: true }) res: Response) {
    return this.transport.deliver(
      res,
      { client: 'BROWSER', ip: '127.0.0.1' },
      credentials,
    );
  }
  @Get('clear') clear(@Res({ passthrough: true }) res: Response) {
    this.transport.clear(res);
    return { ok: true };
  }
  @Get('parse') parse(@Req() req: Request) {
    return this.transport.parse(req);
  }
}
describe('Secure production cookie formatting (offline)', () => {
  let app: INestApplication;
  let server: Server;
  beforeAll(async () => {
    const config = authConfiguration(
      {
        AUTH_PUBLIC_API_ORIGIN: 'https://localhost:3000',
        AUTH_ALLOWED_BROWSER_ORIGINS: 'https://localhost:5173',
        AUTH_RATE_HMAC_KEY: Buffer.alloc(32, 9).toString('base64url'),
      },
      'production',
      3000,
    );
    const module = await Test.createTestingModule({
      controllers: [CookieController],
      providers: [
        AuthTransportService,
        { provide: ConfigService, useValue: new ConfigService(config) },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    await app.init();
    const value: unknown = app.getHttpServer();
    if (!isHttpServer(value)) throw new Error('Expected test server');
    server = value;
  });
  afterAll(async () => {
    await app?.close();
  });
  it('uses __Host names, Secure, HttpOnly, Lax, root path and clipped expiry without a Domain', async () => {
    const response = await request(server).get('/transport-unit/browser');
    const cookies: unknown = response.headers['set-cookie'];
    expect(
      Array.isArray(cookies) &&
        cookies.length === 2 &&
        cookies.every(
          (v: unknown) =>
            typeof v === 'string' &&
            v.startsWith('__Host-hf-') &&
            v.includes('; Secure') &&
            v.includes('; HttpOnly') &&
            v.includes('SameSite=Lax') &&
            v.includes('Path=/') &&
            !v.includes('Domain='),
        ),
    ).toBe(true);
    const body: unknown = response.body;
    expect(
      typeof body === 'object' &&
        body !== null &&
        ('accessToken' in body || 'refreshToken' in body),
    ).toBe(false);
  });
  it('removes cookies with the same host-only security and path attributes', async () => {
    const response = await request(server).get('/transport-unit/clear');
    const cookies: unknown = response.headers['set-cookie'];
    expect(
      Array.isArray(cookies) &&
        cookies.every(
          (v: unknown) =>
            typeof v === 'string' &&
            v.startsWith('__Host-hf-') &&
            v.includes('; Secure') &&
            v.includes('HttpOnly') &&
            v.includes('SameSite=Lax') &&
            v.includes('Path=/') &&
            v.includes('Expires=Thu, 01 Jan 1970'),
        ),
    ).toBe(true);
  });
  it('rejects plain HTTP even with spoofed forwarded TLS headers when no proxy is trusted', async () => {
    const response = await request(server).get('/transport-unit/parse').set({
      Host: 'localhost:3000',
      'X-HanoFlow-Client': 'native',
      'X-Forwarded-Proto': 'https',
    });
    expect(response.status).toBe(400);
  });
});
