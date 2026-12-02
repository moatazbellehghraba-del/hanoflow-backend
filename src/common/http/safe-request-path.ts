import type { Request } from 'express';

// Authentication errors and access logs never reflect credential-bearing URL
// segments. Known auth routes are fixed labels; session IDs are route parameters.
export function safeRequestPath(request: Request): string {
  const path = request.originalUrl.split('?')[0] ?? request.path;
  if (path.startsWith('/api/v1/auth')) {
    const match =
      /^\/api\/v1\/auth\/(login|refresh|logout|logout-all|me|memberships|select-tenant|sessions)$/.exec(
        path,
      );
    if (match) return '/api/v1/auth/' + match[1];
    if (/^\/api\/v1\/auth\/sessions\/[^/]+$/.test(path))
      return '/api/v1/auth/sessions/:id';
    return '/api/v1/auth/[unmatched]';
  }
  return path.replace(/hf[ar]_[A-Za-z0-9_-]+/g, '[redacted]');
}
