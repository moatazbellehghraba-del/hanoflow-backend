import 'reflect-metadata';
import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  AuthRateService,
  AUTH_RATE_CLIENT,
  AuthRateDenied,
  createAuthRateClient,
  type AuthRateClient,
} from './auth-rate.service.js';
const config = new ConfigService({
  AUTH_RATE_HMAC_KEY: Buffer.alloc(32, 9).toString('base64url'),
  QUEUE_PREFIX: 'unit-auth',
  REDIS_URL: 'redis://127.0.0.1:1/0',
});
describe('Authentication admission failure boundaries (offline)', () => {
  function fake() {
    return {
      status: 'ready',
      connect: jest
        .fn<AuthRateClient['connect']>()
        .mockResolvedValue(undefined),
      eval: jest.fn<AuthRateClient['eval']>().mockResolvedValue([1, 60]),
      on: jest.fn<AuthRateClient['on']>(),
      disconnect: jest.fn<AuthRateClient['disconnect']>(),
    } satisfies AuthRateClient;
  }
  async function service(client: AuthRateClient) {
    const module = await Test.createTestingModule({
      providers: [
        AuthRateService,
        { provide: ConfigService, useValue: config },
        { provide: AUTH_RATE_CLIENT, useValue: client },
      ],
    }).compile();
    return { module, rate: module.get(AuthRateService) };
  }
  it('does not replay an ambiguous command failure and retains no raw driver diagnostics', async () => {
    const client = fake();
    client.eval.mockRejectedValue(new Error('private-driver-detail'));
    const { module, rate } = await service(client);
    try {
      await expect(
        rate.admit('login-account', 'synthetic-account'),
      ).rejects.toThrow('Authentication temporarily unavailable');
      expect(client.eval).toHaveBeenCalledTimes(1);
    } finally {
      await module.close();
    }
  });
  it('never converts an explicit denial into protective outage bypass', async () => {
    const client = fake();
    client.eval.mockResolvedValue([0, 45]);
    const { module, rate } = await service(client);
    try {
      await expect(
        rate.admit('read-ip', '127.0.0.1', true),
      ).rejects.toBeInstanceOf(AuthRateDenied);
      expect(client.eval).toHaveBeenCalledTimes(1);
    } finally {
      await module.close();
    }
  });
  it('fails issuers closed on capacity exhaustion while leaving protective PostgreSQL authentication to the caller', async () => {
    const client = fake();
    client.eval.mockResolvedValue([-1, 1]);
    const { module, rate } = await service(client);
    try {
      await expect(
        rate.admit('refresh-session', 'server-derived-session'),
      ).rejects.toMatchObject({ status: 503 });
      await expect(
        rate.admit('revoke-session', 'server-derived-session', true),
      ).resolves.toBeUndefined();
    } finally {
      await module.close();
    }
  });
  it('shares a bounded cold connection attempt instead of issuing premature commands', async () => {
    const client = fake();
    client.status = 'wait';
    let ready = () => {};
    const connected = new Promise<void>((resolve) => {
      ready = resolve;
    });
    client.connect.mockImplementation(() => {
      client.status = 'connecting';
      return connected;
    });
    const { module, rate } = await service(client);
    try {
      const a = rate.admit('login-account', 'one'),
        b = rate.admit('login-account', 'two');
      expect(client.connect).toHaveBeenCalledTimes(1);
      expect(client.eval).not.toHaveBeenCalled();
      ready();
      await Promise.all([a, b]);
      expect(client.eval).toHaveBeenCalledTimes(2);
    } finally {
      await module.close();
    }
  });
  it('domain-separates opaque keys and never sends raw account/source identifiers to Redis', async () => {
    const client = fake();
    const { module, rate } = await service(client);
    try {
      await rate.admit('login-account', 'synthetic@example.test');
      await rate.admit('login-pair', 'synthetic@example.test');
      const a = client.eval.mock.calls[0]?.[3],
        b = client.eval.mock.calls[1]?.[3];
      expect(
        typeof a === 'string' &&
          typeof b === 'string' &&
          a !== b &&
          /:[0-9a-f]{64}$/.test(a) &&
          !a.includes('synthetic'),
      ).toBe(true);
    } finally {
      await module.close();
    }
  });
  it('keeps finite commands, disabled buffering/replay, private connection ownership and existing deadlines', () => {
    const client = createAuthRateClient(config);
    try {
      expect(client.options.lazyConnect).toBe(true);
      expect(client.options.enableOfflineQueue).toBe(false);
      expect(client.options.autoResendUnfulfilledCommands).toBe(false);
      expect(client.options.maxRetriesPerRequest).toBe(0);
      expect(client.options.connectTimeout).toBe(2000);
      expect(client.options.commandTimeout).toBe(1000);
    } finally {
      client.disconnect();
    }
  });
});
