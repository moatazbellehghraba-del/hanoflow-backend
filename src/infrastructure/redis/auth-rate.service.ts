import { createHmac } from 'node:crypto';
import {
  Injectable,
  Inject,
  ServiceUnavailableException,
  HttpException,
} from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';

// One namespace tracker plus at most 9,999 expiring counters. Redis TIME owns
// boundaries. Cleanup is bounded to 100 tracker members; counter TTLs clean data.
export const AUTH_RATE_SCRIPT = `
local t=redis.call('TIME')
local now=tonumber(t[1])*1000+math.floor(tonumber(t[2])/1000)
local expired=redis.call('ZRANGEBYSCORE',KEYS[1],'-inf',now,'LIMIT',0,100)
if #expired>0 then redis.call('ZREM',KEYS[1],unpack(expired)) end
local width=tonumber(ARGV[2])
local start=math.floor(now/width)*width
local finish=start+width
local value=redis.call('GET',KEYS[2])
local count=0
if value then
 local s,n=string.match(value,'^(%d+):(%d+)$')
 if not s then return {-1,1} end
 if tonumber(s)==start then count=tonumber(n) end
end
local retry=math.max(1,math.ceil((finish-now)/1000))
if count>=tonumber(ARGV[1]) then return {0,retry} end
if not redis.call('ZSCORE',KEYS[1],KEYS[2]) and redis.call('ZCARD',KEYS[1])>=9999 then return {-1,retry} end
redis.call('ZADD',KEYS[1],finish,KEYS[2])
redis.call('SET',KEYS[2],tostring(start)..':'..tostring(count+1),'PXAT',finish)
return {1,retry}
`;

export class AuthRateDenied extends HttpException {
  constructor(readonly retryAfter: number) {
    super({ code: 'RATE_LIMITED', message: 'Too many requests' }, 429);
  }
}
export type AuthRateScope =
  | 'login-ip-short'
  | 'login-ip-long'
  | 'login-account'
  | 'login-pair'
  | 'refresh-ip'
  | 'refresh-session'
  | 'select-ip'
  | 'select-session'
  | 'read-ip'
  | 'read-session'
  | 'revoke-ip'
  | 'revoke-session';
const limits: Record<AuthRateScope, readonly [number, number]> = {
  'login-ip-short': [30, 300000],
  'login-ip-long': [300, 3600000],
  'login-account': [10, 900000],
  'login-pair': [5, 900000],
  'refresh-ip': [60, 60000],
  'refresh-session': [10, 60000],
  'select-ip': [30, 60000],
  'select-session': [6, 60000],
  'read-ip': [120, 60000],
  'read-session': [60, 60000],
  'revoke-ip': [30, 60000],
  'revoke-session': [10, 60000],
};

export const AUTH_RATE_CLIENT = Symbol('AUTH_RATE_CLIENT');
export interface AuthRateClient {
  readonly status: string;
  connect(): Promise<unknown>;
  eval(
    script: string,
    keyCount: number,
    ...args: (string | number)[]
  ): Promise<unknown>;
  on(event: 'error', listener: () => void): unknown;
  disconnect(): void;
}
export function createAuthRateClient(config: ConfigService): Redis {
  return new Redis(config.getOrThrow<string>('REDIS_URL'), {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    autoResendUnfulfilledCommands: false,
    commandTimeout: 1000,
    connectTimeout: 2000,
    retryStrategy: (attempt) => Math.min(250 * attempt, 2000),
  });
}
@Injectable()
export class AuthRateService implements OnModuleDestroy {
  private readonly secret: string;
  private readonly prefix: string;
  private connecting?: Promise<unknown>;
  constructor(
    config: ConfigService,
    @Inject(AUTH_RATE_CLIENT) private readonly client: AuthRateClient,
  ) {
    this.secret = config.getOrThrow<string>('AUTH_RATE_HMAC_KEY');
    this.prefix =
      config.getOrThrow<string>('QUEUE_PREFIX') + ':auth:v1:{auth}:';
    this.client.on('error', () => {
      /* no driver diagnostics or secret URL */
    });
  }
  async admit(
    scope: AuthRateScope,
    identity: string,
    protective = false,
  ): Promise<void> {
    const opaque = createHmac('sha256', this.secret)
      .update(scope + '\0' + identity)
      .digest('hex');
    const key = this.prefix + scope + ':' + opaque;
    const [limit, width] = limits[scope];
    try {
      if (this.client.status === 'wait') {
        this.connecting ??= this.client.connect().finally(() => {
          this.connecting = undefined;
        });
      }
      // Concurrent cold callers share one bounded connect attempt.
      if (this.connecting) await this.connecting;
      const result = await this.client.eval(
        AUTH_RATE_SCRIPT,
        2,
        this.prefix + 'budget',
        key,
        limit,
        width,
      );
      if (!Array.isArray(result) || result.length !== 2)
        throw new Error('Invalid admission result');
      if (result[0] === 0) throw new AuthRateDenied(Number(result[1]));
      if (result[0] !== 1) throw new Error('Unavailable admission capacity');
    } catch (error) {
      if (error instanceof AuthRateDenied) throw error;
      if (!protective)
        throw new ServiceUnavailableException({
          code: 'SERVICE_UNAVAILABLE',
          message: 'Authentication temporarily unavailable',
        });
    }
  }
  onModuleDestroy(): void {
    this.client.disconnect();
  }
}
