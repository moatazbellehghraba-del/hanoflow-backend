import 'reflect-metadata';
import { ConsoleLogger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { Server } from 'node:http';
import { AppModule } from './app.module.js';
import { setupApplication } from './config/setup-application.js';

const logger = new ConsoleLogger({ json: true });
async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { logger });
  setupApplication(app);
  const config = app.get(ConfigService);
  const local = config.getOrThrow<boolean>('AUTH_DEV_ALLOW_HTTP');
  await app.listen(
    config.getOrThrow<number>('PORT'),
    local ? '127.0.0.1' : '0.0.0.0',
  );
  if (local) {
    const server: unknown = app.getHttpServer();
    const address = server instanceof Server ? server.address() : null;
    if (
      !address ||
      typeof address !== 'object' ||
      !('address' in address) ||
      !['127.0.0.1', '::1'].includes(String(address.address))
    ) {
      await app.close();
      throw new Error('Unsafe HTTP listener');
    }
  }
}
bootstrap().catch(() => {
  logger.error(
    'Application startup failed. Check environment configuration and runtime diagnostics.',
  );
  process.exitCode = 1;
});
