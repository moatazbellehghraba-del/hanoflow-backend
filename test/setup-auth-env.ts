import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { parse } from 'dotenv';
import { getTestDatabaseUrl } from './helpers/database-target.js';
import { getRedisTestTarget } from './helpers/redis-target.js';

// Only restricted runtime configuration enters the application environment.
// Keep DATABASE_URL as the distinct development guard reference; the Nest test
// ConfigService explicitly substitutes the validated TEST_DATABASE_URL below.
const runtime = parse(readFileSync('.env.test-runtime'));
getTestDatabaseUrl(runtime);
const redis = parse(readFileSync('.env.redis-test'));
getRedisTestTarget(redis);
for (const key of [
  'DATABASE_URL',
  'TEST_DATABASE_URL',
  'DATABASE_RUNTIME_USER',
  'POSTGRES_PORT',
  'AUTH_RATE_HMAC_KEY',
]) {
  const value = runtime[key];
  if (!value)
    throw new Error('Incomplete restricted authentication test configuration');
  process.env[key] = value;
}
process.env.TEST_REDIS_URL = redis.TEST_REDIS_URL;
process.env.TEST_REDIS_INSTANCE_ID = redis.TEST_REDIS_INSTANCE_ID;
process.env.REDIS_URL = redis.TEST_REDIS_URL;
process.env.NODE_ENV = 'development';
process.env.PORT = '3000';
process.env.QUEUE_PREFIX = 'hanoflow-auth-' + randomUUID();
process.env.AUTH_PUBLIC_API_ORIGIN = 'http://localhost:3000';
process.env.AUTH_ALLOWED_BROWSER_ORIGINS =
  'http://localhost:3000,http://localhost:5173';
process.env.AUTH_TRUSTED_PROXY_CIDRS = '';
process.env.AUTH_DEV_ALLOW_HTTP = 'true';
