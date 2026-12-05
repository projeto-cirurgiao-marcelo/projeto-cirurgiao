import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import * as crypto from 'crypto';

/** Cabeçalho X-Cron-Secret == env PUSH_CRON_SECRET (Cloud Scheduler). */
@Injectable()
export class CronSecretGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.config.get<string>('PUSH_CRON_SECRET');
    if (!expected) throw new UnauthorizedException('cron not configured');
    const req = context.switchToHttp().getRequest<Request>();
    const a = Buffer.from(expected);
    const b = Buffer.from((req.headers['x-cron-secret'] as string | undefined) ?? '');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new UnauthorizedException('invalid cron secret');
    }
    return true;
  }
}
