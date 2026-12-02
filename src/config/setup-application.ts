import { ValidationPipe, VersioningType } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { requestMetadata } from '../common/http/request-metadata.js';

export function setupApplication(app: INestApplication): void {
  app.use(requestMetadata);
  const adapter = app.getHttpAdapter();
  if (adapter instanceof ExpressAdapter) {
    const config = app.get(ConfigService);
    const express = adapter.getInstance<import('express').Express>();
    express.set('etag', false);
    express.set(
      'trust proxy',
      config
        .getOrThrow<string>('AUTH_TRUSTED_PROXY_CIDRS')
        .split(',')
        .filter(Boolean),
    );
    app.use(
      (
        req: import('express').Request,
        res: import('express').Response,
        next: import('express').NextFunction,
      ) => {
        if (req.path === '/graphql' || req.path.startsWith('/api/v1/auth')) {
          res.setHeader('Cache-Control', 'no-store');
          delete req.headers['if-none-match'];
          delete req.headers['if-modified-since'];
        }
        next();
      },
    );
    const origins = config
      .getOrThrow<string>('AUTH_ALLOWED_BROWSER_ORIGINS')
      .split(',');
    app.enableCors({
      origin: origins,
      credentials: true,
      methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-HanoFlow-Client',
        'X-HanoFlow-CSRF',
        'X-HanoFlow-Expected-Tenant',
        'X-HanoFlow-Context-Version',
      ],
      exposedHeaders: ['X-Request-Id', 'Retry-After'],
      maxAge: 600,
    });
    adapter.useBodyParser('json', false, { limit: '100kb' });
    adapter.useBodyParser('urlencoded', false, {
      limit: '100kb',
      extended: true,
    });
  }
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      validationError: { target: false, value: false },
    }),
  );
  app.enableShutdownHooks();
}
