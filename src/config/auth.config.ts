import { isIP } from 'node:net';

export interface AuthConfiguration {
  AUTH_PUBLIC_API_ORIGIN: string;
  AUTH_ALLOWED_BROWSER_ORIGINS: string;
  AUTH_TRUSTED_PROXY_CIDRS: string;
  AUTH_RATE_HMAC_KEY: string;
  AUTH_DEV_ALLOW_HTTP: boolean;
}
export function authConfiguration(
  input: Record<string, unknown>,
  environment: string,
  port: number,
): AuthConfiguration {
  const http =
    input.AUTH_DEV_ALLOW_HTTP === true || input.AUTH_DEV_ALLOW_HTTP === 'true';
  if (
    input.AUTH_DEV_ALLOW_HTTP !== undefined &&
    input.AUTH_DEV_ALLOW_HTTP !== true &&
    input.AUTH_DEV_ALLOW_HTTP !== false &&
    input.AUTH_DEV_ALLOW_HTTP !== 'true' &&
    input.AUTH_DEV_ALLOW_HTTP !== 'false'
  )
    throw new Error('Invalid AUTH_DEV_ALLOW_HTTP');
  if (http && environment !== 'development')
    throw new Error('Invalid AUTH_DEV_ALLOW_HTTP');
  const origin = (raw: unknown): string => {
    if (typeof raw !== 'string')
      throw new Error('Invalid authentication origin');
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new Error('Invalid authentication origin');
    }
    if (
      url.origin !== raw ||
      url.hostname.includes('*') ||
      url.username ||
      url.password ||
      (url.protocol !== 'https:' &&
        !(
          http &&
          url.protocol === 'http:' &&
          ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
        ))
    )
      throw new Error('Invalid authentication origin');
    return raw;
  };
  const api = origin(input.AUTH_PUBLIC_API_ORIGIN);
  const origins =
    typeof input.AUTH_ALLOWED_BROWSER_ORIGINS === 'string'
      ? input.AUTH_ALLOWED_BROWSER_ORIGINS.split(',')
      : [];
  if (!origins.length || new Set(origins).size !== origins.length)
    throw new Error('Invalid AUTH_ALLOWED_BROWSER_ORIGINS');
  origins.forEach(origin);
  if (
    http &&
    (api !== `http://localhost:${port}` ||
      origins.some((o) => ![api, 'http://localhost:5173'].includes(o)))
  )
    throw new Error('Unapproved local authentication origin');
  const proxies =
    typeof input.AUTH_TRUSTED_PROXY_CIDRS === 'string'
      ? input.AUTH_TRUSTED_PROXY_CIDRS
      : '';
  if (
    proxies
      .split(',')
      .filter(Boolean)
      .some((c) => {
        const [ip, bits, ...rest] = c.split('/');
        const kind = isIP(ip ?? '');
        return (
          !kind ||
          rest.length > 0 ||
          (bits !== undefined &&
            (!/^\d+$/.test(bits) ||
              Number(bits) < 1 ||
              Number(bits) > (kind === 4 ? 32 : 128)))
        );
      })
  )
    throw new Error('Invalid AUTH_TRUSTED_PROXY_CIDRS');
  const key = input.AUTH_RATE_HMAC_KEY;
  if (
    typeof key !== 'string' ||
    !/^[A-Za-z0-9_-]{43,128}$/.test(key) ||
    Buffer.from(key, 'base64url').length < 32 ||
    Buffer.from(key, 'base64url').toString('base64url') !== key
  )
    throw new Error('Invalid AUTH_RATE_HMAC_KEY');
  return {
    AUTH_PUBLIC_API_ORIGIN: api,
    AUTH_ALLOWED_BROWSER_ORIGINS: origins.join(','),
    AUTH_TRUSTED_PROXY_CIDRS: proxies,
    AUTH_RATE_HMAC_KEY: key,
    AUTH_DEV_ALLOW_HTTP: http,
  };
}
