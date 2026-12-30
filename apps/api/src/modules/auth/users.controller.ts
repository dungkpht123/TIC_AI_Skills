import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { hash } from '@node-rs/argon2';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsBoolean, IsIn, IsOptional, Matches, MaxLength, MinLength } from 'class-validator';
import { Allow, SignedIn } from '../../common/access.ts';
import { currentUser } from '../../common/context.ts';
import { Id, OptionalRefId, Text } from '../../common/dto.ts';
import { found, rule } from '../../common/errors.ts';
import { audit } from '../../db/audit.ts';
import { PrismaService } from '../../db/prisma.service.ts';
import { Role } from '../../generated/prisma/client.ts';

class CreateUserDto {
  @Matches(/^[a-z0-9._-]{3,50}$/, { message: 'Vui lòng nhập tên đăng nhập 3 đến 50 ký tự: chữ thường không dấu, số, dấu chấm, gạch ngang, gạch dưới.' }) username: string;
  @Text('họ tên', 100) fullName: string;
  @MinLength(12, { message: 'Vui lòng nhập mật khẩu tạm có ít nhất 12 ký tự.' }) @MaxLength(200) temporaryPassword: string;
  @IsArray() @ArrayNotEmpty({ message: 'Vui lòng chọn ít nhất một vai trò.' }) @ArrayUnique() @IsIn(Object.values(Role), { each: true }) roles: Role[];
  @OptionalRefId() teamId?: string | null;
}
class UpdateUserDto {
  @IsOptional() @Text('họ tên', 100) fullName?: string;
  @IsOptional() @MinLength(12, { message: 'Vui lòng nhập mật khẩu tạm có ít nhất 12 ký tự.' }) @MaxLength(200) temporaryPassword?: string;
  @IsOptional() @IsArray() @ArrayNotEmpty({ message: 'Vui lòng chọn ít nhất một vai trò.' }) @ArrayUnique() @IsIn(Object.values(Role), { each: true }) roles?: Role[];
  @OptionalRefId() teamId?: string | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
class TeamDto {
  @Text('tên nhóm', 100) name: string;
}

const shown = { id: true, username: true, fullName: true, roles: true, isActive: true, mustChangePassword: true, team: { select: { id: true, name: true } }, createdAt: true } as const;

@Controller()
export class UsersController {
  constructor(private readonly db: PrismaService) {}

  @Get('users') @Allow('user.manage')
  list() {
    return this.db.user.findMany({ orderBy: { username: 'asc' }, select: shown });
  }

  @Post('users') @Allow('user.manage')
  async create(@Body() { temporaryPassword, ...dto }: CreateUserDto) {
    const passwordHash = await hash(temporaryPassword);
    return this.db.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { ...dto, passwordHash }, select: shown });
      await audit(tx, 'user.created', 'user', user.id, { roles: dto.roles });
      return user;
    });
  }

  @Patch('users/:id') @Allow('user.manage')
  async update(@Id() id: string, @Body() { temporaryPassword, ...dto }: UpdateUserDto) {
    // Otherwise one owner could give themselves every reviewer role, or lock the last owner out.
    if (id === currentUser().id) rule('Bạn không thể tự sửa tài khoản quản trị của mình. Hãy nhờ một Platform Owner khác.');
    const passwordHash = temporaryPassword && (await hash(temporaryPassword));
    return this.db.$transaction(async (tx) => {
      const before = found(await tx.user.findUnique({ where: { id } }));
      const user = await tx.user.update({ where: { id }, data: { ...dto, ...(passwordHash && { passwordHash, mustChangePassword: true }) }, select: shown });
      if (passwordHash || dto.isActive === false) await tx.session.deleteMany({ where: { userId: id } });
      await audit(tx, 'user.updated', 'user', id, {
        fields: [...Object.keys(dto), ...(passwordHash ? ['temporaryPassword'] : [])], rolesBefore: before.roles, rolesAfter: user.roles, isActive: user.isActive,
      });
      return user;
    });
  }

  @Get('teams') @SignedIn()
  teams() {
    return this.db.team.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } });
  }

  @Post('teams') @Allow('user.manage')
  createTeam(@Body() dto: TeamDto) {
    return this.db.$transaction(async (tx) => {
      const team = await tx.team.create({ data: dto, select: { id: true, name: true } });
      await audit(tx, 'team.created', 'team', team.id);
      return team;
    });
  }
}
