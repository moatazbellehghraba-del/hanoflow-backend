import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { Redis } from 'ioredis';

// This launcher never reads administration, migration or fixture credentials.
const runtime = parse(readFileSync('.env.test-runtime'));
let target;
try {
  target = new URL(runtime.TEST_DATABASE_URL);
} catch {
  throw new Error('Unsafe manual test runtime target');
}
if (
  target.hostname !== '127.0.0.1' ||
  target.port !== '5434' ||
  target.pathname !== '/hanoflow_test' ||
  target.username !== 'hanoflow_runtime'
)
  throw new Error('Unsafe manual test runtime target');
const redis = parse(readFileSync('.env.redis-test'));
if (redis.TEST_REDIS_URL !== 'redis://127.0.0.1:6381/0')
  throw new Error('Unsafe manual Redis target');
let owned;
try {
  owned = JSON.parse(readFileSync('.env.auth-fixture-manifest.json'));
} catch {
  throw new Error('Missing or invalid manual fixture marker');
}
if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(owned.run))
  throw new Error('Unsafe manual fixture marker');
const probe = new Redis(redis.TEST_REDIS_URL, {
  lazyConnect: true,
  enableOfflineQueue: false,
  maxRetriesPerRequest: 0,
  commandTimeout: 1000,
  connectTimeout: 2000,
  retryStrategy: () => null,
});
probe.on('error', () => undefined);
try {
  await probe.connect();
  if (
    (await probe.get('hanoflow:test-instance')) !==
    'hanoflow-redis-test:' + redis.TEST_REDIS_INSTANCE_ID
  )
    throw new Error('Manual test Redis marker mismatch');
} finally {
  probe.disconnect();
}
Object.assign(process.env, {
  DATABASE_URL: runtime.TEST_DATABASE_URL,
  NODE_ENV: 'development',
  PORT: '3000',
  REDIS_URL: redis.TEST_REDIS_URL,
  QUEUE_PREFIX: 'hanoflow-auth-manual-' + owned.run,
  AUTH_RATE_HMAC_KEY: runtime.AUTH_RATE_HMAC_KEY,
  AUTH_DEV_ALLOW_HTTP: 'true',
  AUTH_PUBLIC_API_ORIGIN: 'http://localhost:3000',
  AUTH_ALLOWED_BROWSER_ORIGINS: 'http://localhost:3000,http://localhost:5173',
  AUTH_TRUSTED_PROXY_CIDRS: '',
});
const { NestFactory } = await import('@nestjs/core');
const { AppModule } = await import('../dist/app.module.js');
const { setupApplication } =
  await import('../dist/config/setup-application.js');
const { PrismaService } =
  await import('../dist/infrastructure/database/prisma.service.js');
const app = await NestFactory.create(AppModule, { logger: false });
setupApplication(app);
try {
  await app.init();
  const who = await app.get(PrismaService)
    .$queryRaw`SELECT current_database() db,current_user role,session_user login`;
  if (
    who[0]?.db !== 'hanoflow_test' ||
    who[0]?.role !== 'hanoflow_runtime' ||
    who[0]?.login !== 'hanoflow_runtime'
  )
    throw new Error('Actual manual runtime identity mismatch');
  await app.listen(3000, '127.0.0.1');
  // IPC is available only to an owning local test launcher, never through HTTP.
  // Close naturally rather than forcing process exit to hide retained resources.
  if (process.connected) {
    let closing = false;
    const close = async () => {
      if (closing) return;
      closing = true;
      await app.close();
      if (process.connected) process.disconnect();
    };
    process.on('message', (value) => {
      if (value?.action === 'close-auth-test-server') void close();
    });
    process.once('disconnect', () => {
      void close();
    });
  }
  console.log(
    'Guarded manual authentication server: http://localhost:3000; isolated test services only.',
  );
} catch {
  await app.close();
  throw new Error('Manual authentication server could not start safely');
}
