// Offline tests never use a developer's real connection string.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://unit:unit@127.0.0.1:1/hanoflow_unit';

process.env.REDIS_URL = 'redis://127.0.0.1:1/0';
process.env.QUEUE_PREFIX = 'hanoflow-unit';
process.env.AUTH_PUBLIC_API_ORIGIN = 'https://localhost:3000';
process.env.AUTH_ALLOWED_BROWSER_ORIGINS = 'https://localhost:5173';
process.env.AUTH_RATE_HMAC_KEY = Buffer.alloc(32, 7).toString('base64url');
process.env.AUTH_DEV_ALLOW_HTTP = 'false';
process.env.AUTH_TRUSTED_PROXY_CIDRS = '';
