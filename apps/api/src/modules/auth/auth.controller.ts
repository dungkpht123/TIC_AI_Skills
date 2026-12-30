import { randomBytes } from 'node:crypto';
import { Body, Controller, Get, HttpCode, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { hash, verify } from '@node-rs/argon2';
import { IsString, MaxLength, MinLength } from 'class-validator';
import type { Response } from 'express';
import { can, DuringPasswordChange, hashToken, isSoloAdmin, type Permission, permissions, Public, SESSION_COOKIE } from '../../common/access.ts';
import { context, currentUser, type CurrentUser } from '../../common/context.ts';
import { Text } from '../../common/dto.ts';
import { fail, rule } from '../../common/errors.ts';
import { config } from '../../config.ts';
import { audit } from '../../db/audit.ts';
import { PrismaService } from '../../db/prisma.service.ts';

const SESSION_HOURS = 12;
const cookie = { httpOnly: true, sameSite: 'strict', secure: config.isProduction, path: '/' } as const;
// Compared against when the account does not exist, so both answers take the same time.
const noAccountHash = await hash(randomBytes(16).toString('hex'));

export class NewPassword {
  @IsString() @MinLength(12, { message: 'Vui lòng nhập mật khẩu có ít nhất 12 ký tự.' }) @MaxLength(200) newPassword: string;
}
class LoginDto {
  @Text('tên đăng nhập', 50) username: string;
  @IsString() @MaxLength(200) password: string;
}
class ChangePasswordDto extends NewPassword {
  @IsString() @MaxLength(200) currentPassword: string;
}

const describe = ({ id, username, fullName, roles, teamId, mustChangePassword }: Omit<CurrentUser, 'tokenHash'>) => ({
  id, username, fullName, roles, teamId, mustChangePassword,
  // For showing and hiding buttons. The server checks again on every request.
  permissions: (Object.keys(permissions) as Permission[]).filter((permission) => can({ roles }, permission)),
  isSoloAdmin: isSoloAdmin({ roles }),
});

@Controller('auth')
export class AuthController {
  constructor(private readonly db: PrismaService) {}

  @Post('login') @Public() @HttpCode(200) @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response) {
    const user = await this.db.user.findUnique({ where: { username: dto.username.toLowerCase() } });
    const isCorrect = await verify(user?.passwordHash ?? noAccountHash, dto.password);
    if (!user || !isCorrect || !user.isActive) {
      // The typed name is not logged: people sometimes type their password there.
      await audit(this.db, 'auth.login_failed', 'user', user?.id ?? null);
      return fail(401, 'WRONG_CREDENTIALS', 'Tên đăng nhập hoặc mật khẩu không đúng.');
    }
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_HOURS * 3_600_000);
    context().user = { ...user, tokenHash: hashToken(token) };
    await this.db.$transaction(async (tx) => {
      await tx.session.deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date() } } });
      await tx.session.create({ data: { tokenHash: hashToken(token), userId: user.id, expiresAt } });
      await audit(tx, 'auth.login', 'user', user.id);
    });
    response.cookie(SESSION_COOKIE, token, { ...cookie, expires: expiresAt });
    return describe(user);
  }

  @Post('logout') @DuringPasswordChange() @HttpCode(204)
  async logout(@Res({ passthrough: true }) response: Response) {
    const { id, tokenHash } = currentUser();
    await this.db.$transaction(async (tx) => {
      await tx.session.deleteMany({ where: { tokenHash } });
      await audit(tx, 'auth.logout', 'user', id);
    });
    response.clearCookie(SESSION_COOKIE, cookie);
  }

  @Get('me') @DuringPasswordChange()
  me() {
    return describe(currentUser());
  }

  @Post('change-password') @DuringPasswordChange() @HttpCode(204)
  async changePassword(@Body() dto: ChangePasswordDto) {
    const { id, tokenHash } = currentUser();
    const { passwordHash } = await this.db.user.findUniqueOrThrow({ where: { id } });
    if (!(await verify(passwordHash, dto.currentPassword))) rule('Mật khẩu hiện tại không đúng.', 'WRONG_CREDENTIALS');
    if (dto.newPassword === dto.currentPassword) rule('Mật khẩu mới phải khác mật khẩu hiện tại.');
    const newHash = await hash(dto.newPassword);
    await this.db.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { passwordHash: newHash, mustChangePassword: false } });
      await tx.session.deleteMany({ where: { userId: id, tokenHash: { not: tokenHash } } });
      await audit(tx, 'auth.password_changed', 'user', id);
    });
  }
}
