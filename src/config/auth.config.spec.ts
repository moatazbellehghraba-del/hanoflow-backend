import { authConfiguration } from './auth.config.js';
const secure = {
  AUTH_PUBLIC_API_ORIGIN: 'https://localhost:3000',
  AUTH_ALLOWED_BROWSER_ORIGINS: 'https://localhost:5173',
  AUTH_RATE_HMAC_KEY: Buffer.alloc(32, 9).toString('base64url'),
};
const local = {
  ...secure,
  AUTH_PUBLIC_API_ORIGIN: 'http://localhost:3000',
  AUTH_ALLOWED_BROWSER_ORIGINS: 'http://localhost:3000,http://localhost:5173',
  AUTH_DEV_ALLOW_HTTP: 'true',
};
describe('Validated authentication configuration', () => {
  it('rejects wildcard origins with HTTPS outside the local exception', () => {
    expect(() =>
      authConfiguration(
        { ...secure, AUTH_ALLOWED_BROWSER_ORIGINS: 'https://*.example' },
        'production',
        3000,
      ),
    ).toThrow();
  });
  it('defaults to HTTPS, secure cookies and no trusted proxy', () => {
    expect(authConfiguration(secure, 'production', 3000)).toMatchObject({
      AUTH_DEV_ALLOW_HTTP: false,
      AUTH_TRUSTED_PROXY_CIDRS: '',
    });
  });
  it('admits only the explicit approved local HTTP origins', () => {
    expect(
      authConfiguration(local, 'development', 3000).AUTH_DEV_ALLOW_HTTP,
    ).toBe(true);
  });
  it.each(['production', 'test'])(
    'rejects the local HTTP flag in %s',
    (environment) => {
      expect(() => authConfiguration(local, environment, 3000)).toThrow(
        'AUTH_DEV_ALLOW_HTTP',
      );
    },
  );
  it.each([
    'null',
    'https://localhost:5173/path',
    'https://user:secret@localhost:5173',
    'https://*.example',
    'http://192.168.1.2:5173',
    'http://localhost:9999',
  ])('rejects unapproved or malformed origin %#', (origin) => {
    expect(() =>
      authConfiguration(
        { ...local, AUTH_ALLOWED_BROWSER_ORIGINS: origin },
        'development',
        3000,
      ),
    ).toThrow();
  });
  it.each([
    'true',
    '1',
    'loopback',
    '0.0.0.0/0',
    '::/0',
    '127.0.0.1/33',
    '::1/129',
    '10.0.0.0/8,invalid',
  ])('rejects unsafe proxy configuration %#', (AUTH_TRUSTED_PROXY_CIDRS) => {
    expect(() =>
      authConfiguration(
        { ...secure, AUTH_TRUSTED_PROXY_CIDRS },
        'production',
        3000,
      ),
    ).toThrow('AUTH_TRUSTED_PROXY_CIDRS');
  });
  it.each(['', 'short', 'a'.repeat(42), '!'.repeat(43)])(
    'requires a canonical 32-byte or greater HMAC key %#',
    (AUTH_RATE_HMAC_KEY) => {
      expect(() =>
        authConfiguration(
          { ...secure, AUTH_RATE_HMAC_KEY },
          'production',
          3000,
        ),
      ).toThrow('AUTH_RATE_HMAC_KEY');
    },
  );
  it('rejects malformed flags and mismatched local API ports', () => {
    expect(() =>
      authConfiguration(
        { ...local, AUTH_DEV_ALLOW_HTTP: 'yes' },
        'development',
        3000,
      ),
    ).toThrow();
    expect(() => authConfiguration(local, 'development', 3001)).toThrow();
  });
});
