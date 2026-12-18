import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { eq } from 'drizzle-orm';
import { DATABASE_CONNECTION, Db } from '../database/database.module';
import { users } from '../database/schema';
import { IS_PUBLIC_KEY } from './public.decorator';

/** Registered globally (APP_GUARD): every route needs a JWT unless @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    @Inject(DATABASE_CONNECTION) private readonly db: Db,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers['authorization'];
    if (!header) throw new UnauthorizedException('Missing Authorization header');

    const [type, token] = header.split(' ');
    if (!token || type.toLowerCase() !== 'bearer') {
      throw new UnauthorizedException('Invalid Authorization header format');
    }

    let payload: { sub: string };
    try {
      payload = await this.jwt.verifyAsync(token, {
        secret: this.config.getOrThrow<string>('JWT_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const [user] = await this.db
      .select({ id: users.id, username: users.username, isActive: users.isActive })
      .from(users)
      .where(eq(users.id, payload.sub))
      .limit(1);
    if (!user || !user.isActive) {
      throw new UnauthorizedException('User not found or deactivated');
    }

    req.user = { sub: user.id, username: user.username };
    return true;
  }
}
