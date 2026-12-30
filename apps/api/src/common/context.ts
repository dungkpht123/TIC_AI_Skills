import { AsyncLocalStorage } from 'node:async_hooks';
import type { Role } from '../generated/prisma/client.ts';

export interface CurrentUser { id: string; username: string; fullName: string; roles: Role[]; teamId: string | null; mustChangePassword: boolean; tokenHash: string }
interface RequestContext { correlationId: string; user: CurrentUser | null }

const storage = new AsyncLocalStorage<RequestContext>();
export const runInContext = (context: RequestContext, next: () => void) => storage.run(context, next);
export function context(): RequestContext {
  const current = storage.getStore();
  if (!current) throw new Error('No request context');
  return current;
}
export function currentUser(): CurrentUser {
  const { user } = context();
  if (!user) throw new Error('No signed-in user');
  return user;
}
