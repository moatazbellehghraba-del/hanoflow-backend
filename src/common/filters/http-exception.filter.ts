import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ExceptionFilter } from '@nestjs/common';
import type { Request, Response } from 'express';
import { GqlArgumentsHost } from '@nestjs/graphql';
import type { GqlContextType } from '@nestjs/graphql';
import { toGraphqlError } from '../../infrastructure/graphql/graphql-errors.js';
import type { ApiGraphqlContext } from '../../infrastructure/graphql/graphql-context.js';
import { safeRequestPath } from '../http/safe-request-path.js';

function retryAfter(error: unknown): number | undefined {
  if (
    error &&
    typeof error === 'object' &&
    'retryAfter' in error &&
    typeof error.retryAfter === 'number' &&
    Number.isSafeInteger(error.retryAfter) &&
    error.retryAfter > 0
  )
    return error.retryAfter;
  return undefined;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);
  catch(exception: unknown, host: ArgumentsHost): unknown {
    if (host.getType<GqlContextType>() === 'graphql') {
      const context =
        GqlArgumentsHost.create(host).getContext<ApiGraphqlContext>();
      const error = toGraphqlError(exception, context.requestId);
      const retry = retryAfter(exception);
      if (retry !== undefined)
        context.req.res?.setHeader('Retry-After', String(retry));
      if (
        !(exception instanceof HttpException) ||
        exception.getStatus() >= 500
      ) {
        this.logger.error({
          event: 'graphql_error',
          code: error.extensions.code,
          requestId: context.requestId,
        });
      }
      return error;
    }
    if (host.getType() !== 'http') throw exception;
    const context = host.switchToHttp();
    const request = context.getRequest<Request>();
    const response = context.getResponse<Response>();
    const requestPath = safeRequestPath(request);
    const statusCode =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] =
      statusCode === 503 ? 'Service unavailable' : 'Internal server error';
    if (exception instanceof HttpException && statusCode < 500) {
      const body = exception.getResponse();
      message =
        typeof body === 'string'
          ? body
          : ((body as { message?: string | string[] }).message ??
            exception.message);
    }
    if (statusCode === 404) message = 'Not found';
    if (requestPath.startsWith('/api/v1/auth')) {
      const messages: Record<number, string> = {
        400: 'Invalid authentication request',
        401: 'Invalid credentials',
        403: 'Request forbidden',
        404: 'Not found',
        409: 'Session context changed',
        429: 'Too many requests',
        503: 'Service unavailable',
      };
      message = messages[statusCode] ?? 'Request failed';
    }
    if (statusCode >= 500) {
      this.logger.error({
        event: 'http_error',
        statusCode,
        method: request.method,
        path: requestPath,
        requestId: request.requestId,
      });
    }
    const retry = retryAfter(exception);
    if (retry !== undefined) response.setHeader('Retry-After', String(retry));
    const body =
      exception instanceof HttpException ? exception.getResponse() : undefined;
    const code =
      body &&
      typeof body === 'object' &&
      'code' in body &&
      typeof body.code === 'string' &&
      [
        'UNAUTHENTICATED',
        'FORBIDDEN',
        'INVALID_REQUEST',
        'CONTEXT_MISMATCH',
        'RATE_LIMITED',
        'SERVICE_UNAVAILABLE',
      ].includes(body.code)
        ? body.code
        : undefined;
    response.status(statusCode).json({
      statusCode,
      message,
      path: requestPath,
      timestamp: new Date().toISOString(),
      ...(requestPath.startsWith('/api/v1/auth') && code ? { code } : {}),
    });
  }
}
