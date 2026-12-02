import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import {
  AuthRateService,
  AUTH_RATE_CLIENT,
  createAuthRateClient,
} from '../../infrastructure/redis/auth-rate.service.js';
import { IdentityModule } from '../identity/identity.module.js';
import { SessionsModule } from '../sessions/sessions.module.js';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';
import { AuthTransportService } from './auth-transport.service.js';
import { AuthGuard } from './auth.guard.js';
import { AuthResolver } from './auth.resolver.js';

@Module({
  imports: [
    DatabaseModule,
    IdentityModule,
    SessionsModule,
    AuthorizationModule,
    AuditModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthTransportService,
    AuthRateService,
    {
      provide: AUTH_RATE_CLIENT,
      useFactory: createAuthRateClient,
      inject: [ConfigService],
    },
    AuthGuard,
    AuthResolver,
    { provide: APP_GUARD, useExisting: AuthGuard },
  ],
  exports: [AuthService],
})
export class AuthModule {}
