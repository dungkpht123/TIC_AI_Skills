import { type CanActivate, type ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { createHash } from 'node:crypto';
import { audit } from '../db/audit.ts';
import { PrismaService } from '../db/prisma.service.ts';
import { Role } from '../generated/prisma/client.ts';
import { config } from '../config.ts';
import { context, type CurrentUser } from './context.ts';
import { fail } from './errors.ts';

const everyone = Object.values(Role);
const reviewers: Role[] = ['license_reviewer', 'security_reviewer', 'domain_reviewer', 'evaluator'];
/** People who look after the library see every skill, whatever its state. */
const overseers: Role[] = ['platform_owner', 'library_admin', ...reviewers, 'publisher', 'auditor'];

/** The only place that says who may do what. See PROJECT_SPEC.md, section 4. */
export const permissions = {
  'skill.read': everyone,
  'skill.read_all': overseers,
  'skill.author': ['skill_author'],
  'skill.manage': ['library_admin'],
  'skill.publish': ['publisher'],
  'skill.revoke': ['platform_owner', 'security_reviewer', 'license_reviewer'],
  'source.read': everyone,
  'source.manage': ['platform_owner', 'library_admin'],
  'import.read': overseers,
  'import.create': ['library_admin'],
  'review.read': overseers,
  'review.license': ['license_reviewer'],
  'review.security': ['security_reviewer'],
  'review.evaluate': ['evaluator'],
  'review.approve': ['domain_reviewer'],
  'review.reject': reviewers,
  'ai.read': everyone,
  'ai.manage': ['platform_owner', 'agent_admin'],
  'studio.use': ['platform_owner', 'agent_admin', 'skill_author'],
  'automation.use': ['platform_owner', 'agent_admin', 'skill_author'],
  'automation.publish': ['platform_owner', 'agent_admin'],
  'audit.read': ['platform_owner', 'auditor'],
  'user.manage': ['platform_owner'],
} satisfies Record<string, Role[]>;
export type Permission = keyof typeof permissions;

export const isSoloAdmin = (user: Pick<CurrentUser, 'roles'>) => config.soloAdmin && user.roles.includes('library_admin');
export const can = (user: Pick<CurrentUser, 'roles'>, permission: Permission) =>
  isSoloAdmin(user) || user.roles.some((role) => (permissions[permission] as Role[]).includes(role));

export const SESSION_COOKIE = 'tic_session';
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

type Rule = 'public' | 'signed-in' | 'changing-password' | Permission;
const RULE = 'access-rule';
export const Public = () => SetMetadata(RULE, 'public' satisfies Rule);
export const SignedIn = () => SetMetadata(RULE, 'signed-in' satisfies Rule);
/** Also open to people who still have a temporary password. */
export const DuringPasswordChange = () => SetMetadata(RULE, 'changing-password' satisfies Rule);
export const Allow = (permission: Permission) => SetMetadata(RULE, permission satisfies Rule);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly db: PrismaService, private readonly reflector: Reflector) {}

  async canActivate(execution: ExecutionContext): Promise<boolean> {
    const request = execution.switchToHttp().getRequest<Request>();
    // Second line of defence after SameSite=Strict.
    const site = request.headers['sec-fetch-site'];
    if (request.method !== 'GET' && site && site !== 'same-origin' && site !== 'none') fail(403, 'CROSS_SITE', 'Yêu cầu từ trang khác bị từ chối.');

    const access = this.reflector.get<Rule | undefined>(RULE, execution.getHandler());
    if (access === 'public') return true;

    const token: unknown = request.cookies?.[SESSION_COOKIE];
    const session = typeof token === 'string' && token
      ? await this.db.session.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } }) : null;
    if (!session || session.expiresAt <= new Date() || !session.user.isActive) return fail(401, 'SIGN_IN_REQUIRED', 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    const { id, username, fullName, roles, teamId, mustChangePassword } = session.user;
    const user: CurrentUser = { id, username, fullName, roles, teamId, mustChangePassword, tokenHash: session.tokenHash };
    context().user = user;

    if (access === 'changing-password') return true;
    if (mustChangePassword) fail(403, 'PASSWORD_CHANGE_REQUIRED', 'Vui lòng đổi mật khẩu tạm trước khi tiếp tục.');
    if (access === 'signed-in') return true;
    // A route without a rule is closed.
    if (access && can(user, access)) return true;
    await audit(this.db, 'access.denied', 'route', null, { method: request.method, route: String(request.route?.path ?? ''), permission: access ?? null });
    return fail(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này.');
  }
}
