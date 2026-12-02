import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Req,
  Res,
  Param,
  Query,
  HttpCode,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import {
  IsString,
  IsOptional,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateBy,
} from 'class-validator';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { AuthTransportService } from './auth-transport.service.js';
import type { SessionIssuance } from '../sessions/sessions.service.js';

export class EmptyAuthBody {}
export class RefreshAuthBody {
  @IsOptional() @IsString() @MinLength(47) @MaxLength(47) refreshToken?: string;
}
export class LoginAuthBody {
  @IsString() @MinLength(1) @MaxLength(254) email!: string;
  @IsString()
  @MaxLength(1024)
  @ValidateBy({
    name: 'passwordByteBounds',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'string' && Buffer.byteLength(value) <= 1024,
      defaultMessage: () => 'password exceeds supported size',
    },
  })
  password!: string;
}
export class SelectTenantBody extends RefreshAuthBody {
  @IsUUID('4') tenantId!: string;
}
export class MembershipQuery {
  @IsOptional() @IsUUID('4') cursor?: string;
}

@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly transport: AuthTransportService,
  ) {}
  private deliver(req: Request, res: Response, result: SessionIssuance) {
    if (result.status === 'context-mismatch')
      throw new ConflictException({
        code: 'CONTEXT_MISMATCH',
        message: 'Session context changed',
      });
    if (result.status !== 'issued')
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'Invalid credentials',
      });
    return this.transport.deliver(res, this.transport.parse(req, true), result);
  }
  @Post('login')
  @HttpCode(200)
  async login(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: LoginAuthBody,
  ) {
    const lane = this.transport.parse(req, true);
    if (lane.client === 'MOBILE' && lane.access)
      throw new BadRequestException({
        code: 'INVALID_REQUEST',
        message: 'Do not send bearer credentials to login',
      });
    const abort = new AbortController();
    const cancel = () => abort.abort();
    req.once('aborted', cancel);
    res.once('close', cancel);
    try {
      return this.deliver(
        req,
        res,
        await this.auth.login(
          body.email,
          body.password,
          lane.client,
          lane.ip,
          req.requestId ?? '',
          abort.signal,
        ),
      );
    } finally {
      req.off('aborted', cancel);
      res.off('close', cancel);
    }
  }
  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: RefreshAuthBody,
  ) {
    const lane = this.transport.parse(req, true),
      refresh = this.transport.refresh(req, lane, body);
    if (lane.client === 'MOBILE' && lane.access)
      throw new BadRequestException({
        code: 'INVALID_REQUEST',
        message: 'Do not send bearer credentials to refresh',
      });
    if (!refresh)
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'Invalid credentials',
      });
    return this.deliver(
      req,
      res,
      await this.auth.refresh(
        refresh,
        { client: lane.client },
        lane.ip,
        req.requestId ?? '',
      ),
    );
  }
  @Post('select-tenant')
  @HttpCode(200)
  async selectTenant(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: SelectTenantBody,
  ) {
    const lane = this.transport.parse(req, true),
      refresh = this.transport.refresh(req, lane, body);
    const expected = this.transport.expectation(req, lane);
    if (!lane.access || !refresh)
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'Invalid credentials',
      });
    return this.deliver(
      req,
      res,
      await this.auth.select(
        lane.access,
        refresh,
        body.tenantId,
        expected,
        lane.ip,
        req.requestId ?? '',
      ),
    );
  }
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: RefreshAuthBody,
  ) {
    const lane = this.transport.parse(req, true),
      refresh = this.transport.refresh(req, lane, body);
    await this.auth.logout(
      lane.access,
      refresh,
      lane.client,
      lane.ip,
      req.requestId ?? '',
    );
    if (lane.client === 'BROWSER') this.transport.clear(res);
  }
  @Post('logout-all')
  @HttpCode(204)
  async logoutAll(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() _body: EmptyAuthBody,
  ) {
    void _body;
    await this.auth.revoke(this.auth.requestProof(req), req.requestId ?? '');
    if (this.transport.parse(req, true).client === 'BROWSER')
      this.transport.clear(res);
  }
  @Get('me') me(@Req() req: Request) {
    return this.auth.me(this.auth.requestProof(req));
  }
  @Get('memberships') memberships(
    @Req() req: Request,
    @Query() query: MembershipQuery,
  ) {
    return this.auth.memberships(this.auth.requestProof(req), query.cursor);
  }
  @Get('sessions') sessions(@Req() req: Request) {
    return this.auth.activeSessions(this.auth.requestProof(req));
  }
  @Delete('sessions/:id')
  @HttpCode(204)
  revoke(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() _body: EmptyAuthBody,
  ) {
    void _body;
    return this.auth.revoke(
      this.auth.requestProof(req),
      req.requestId ?? '',
      id,
    );
  }
}
