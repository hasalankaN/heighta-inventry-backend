import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Privilege } from './privileges';

export interface AuthUser {
  sub: string;
  username: string;
  isSuperAdmin: boolean;
  allPrivileges: boolean;
  privileges: Privilege[];
}

/** @GetUser() -> whole user, @GetUser('sub') -> user id */
export const GetUser = createParamDecorator(
  (field: keyof AuthUser | undefined, ctx: ExecutionContext) => {
    const user = ctx.switchToHttp().getRequest().user ?? {};
    return field ? user[field] : user;
  },
);
