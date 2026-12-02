import { readFileSync, appendFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { parse } from 'dotenv';
if (process.env.CI !== 'true')
  throw new Error('CI-only authentication configuration');
const file = '.env.test-runtime';
execFileSync('git', ['check-ignore', '--quiet', '--', file], {
  stdio: 'ignore',
});
const current = parse(readFileSync(file));
let u;
try {
  u = new URL(current.TEST_DATABASE_URL);
} catch {
  throw new Error('Unexpected CI runtime configuration');
}
if (
  u.hostname !== '127.0.0.1' ||
  u.port !== '5434' ||
  u.pathname !== '/hanoflow_test' ||
  u.username !== 'hanoflow_runtime' ||
  Object.keys(current).some((k) => k.startsWith('AUTH_'))
)
  throw new Error('Unexpected CI runtime configuration');
appendFileSync(
  file,
  '\n' +
    [
      'AUTH_RATE_HMAC_KEY=' + randomBytes(32).toString('base64url'),
      'AUTH_PUBLIC_API_ORIGIN=https://localhost:3000',
      'AUTH_ALLOWED_BROWSER_ORIGINS=https://localhost:3000,https://localhost:5173',
      'AUTH_TRUSTED_PROXY_CIDRS=',
      'AUTH_DEV_ALLOW_HTTP=false',
    ].join('\n') +
    '\n',
);
console.log(
  'Restricted CI authentication configuration prepared without credential output.',
);
