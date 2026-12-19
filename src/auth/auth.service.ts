import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { eq } from 'drizzle-orm';
import { DATABASE_CONNECTION, Db } from '../database/database.module';
import { users } from '../database/schema';
import { LoginDto } from './dto/login.dto';
import { PRIVILEGES } from './privileges';

@Injectable()
export class AuthService {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly db: Db,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async login(dto: LoginDto) {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.username, dto.username))
      .limit(1);

    const ok =
      !!user && user.isActive && (await bcrypt.compare(dto.password, user.passwordHash));
    if (!ok) throw new UnauthorizedException('Invalid username or password');

    const accessToken = await this.jwt.signAsync(
      { sub: user.id, username: user.username },
      {
        secret: this.config.getOrThrow<string>('JWT_SECRET'),
        expiresIn: (this.config.get<string>('JWT_EXPIRES_IN') ?? '1d') as JwtSignOptions['expiresIn'],
      },
    );
    const effectivePrivileges =
      user.isSuperAdmin || user.allPrivileges ? [...PRIVILEGES] : user.privileges;

    return {
      accessToken,
      user: {
        id: user.id,
        username: user.username,
        isSuperAdmin: user.isSuperAdmin,
        allPrivileges: user.allPrivileges,
        privileges: effectivePrivileges,
      },
    };
  }

  async me(userId: string) {
    const [user] = await this.db
      .select({
        id: users.id,
        username: users.username,
        isActive: users.isActive,
        isSuperAdmin: users.isSuperAdmin,
        allPrivileges: users.allPrivileges,
        privileges: users.privileges,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!user) throw new UnauthorizedException('User not found');
    return {
      ...user,
      privileges:
        user.isSuperAdmin || user.allPrivileges ? [...PRIVILEGES] : user.privileges,
    };
  }
}
