import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface AuthUser {
  sub: string;
  username: string;
}

/** @GetUser() -> whole user, @GetUser('sub') -> user id */
export const GetUser = createParamDecorator(
  (field: keyof AuthUser | undefined, ctx: ExecutionContext) => {
    const user = ctx.switchToHttp().getRequest().user ?? {};
    return field ? user[field] : user;
  },
);
