import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import type { GqlContextType } from '@nestjs/graphql';
import type { Request, Response } from 'express';
import type { ApiGraphqlContext } from '../../infrastructure/graphql/graphql-context.js';
import { HealthController } from '../health/health.controller.js';
import { HealthResolver } from '../health/health.resolver.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthTransportService } from './auth-transport.service.js';

/* eslint-disable @typescript-eslint/unbound-method -- Compare handler identities only; never invoke detached methods. */
const publicHandlers = new Set<unknown>([
  HealthController.prototype.getHealth,
  HealthController.prototype.getReadiness,
  HealthResolver.prototype.getHealth,
]);
const exchanges = new Set<unknown>([
  AuthController.prototype.login,
  AuthController.prototype.refresh,
  AuthController.prototype.selectTenant,
  AuthController.prototype.logout,
]);
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly transport: AuthTransportService,
  ) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const handler = context.getHandler();
    if (publicHandlers.has(handler)) return true;
    const graphql = context.getType<GqlContextType>() === 'graphql';
    if (!graphql && context.getType() !== 'http') return false;
    const req = graphql
      ? GqlExecutionContext.create(context).getContext<ApiGraphqlContext>().req
      : context.switchToHttp().getRequest<Request>();
    const res = graphql
      ? undefined
      : context.switchToHttp().getResponse<Response>();
    res?.setHeader('Cache-Control', 'no-store');
    const mutation = graphql
      ? GqlExecutionContext.create(context).getInfo<{
          operation: { operation: string };
        }>().operation.operation === 'mutation'
      : !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (
      (graphql || !exchanges.has(handler)) &&
      !req.headers['x-hanoflow-client']
    )
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'Invalid credentials',
      });
    const lane = this.transport.parse(req, mutation);
    if (!graphql && exchanges.has(handler)) return true;
    if (!lane.access)
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'Invalid credentials',
      });
    const protective =
      handler === AuthController.prototype.logoutAll ||
      handler === AuthController.prototype.revoke;
    this.auth.bind(
      req,
      await this.auth.authenticate(
        lane.access,
        lane.client,
        lane.ip,
        protective,
      ),
    );
    return true;
  }
}
