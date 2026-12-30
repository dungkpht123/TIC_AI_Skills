import { context } from '../common/context.ts';
import type { Db } from './prisma.service.ts';

type Value = string | number | boolean | null | string[];
/**
 * Writes one line of the audit log, in the same transaction as the change it describes.
 * Metadata holds ids, states, digests and field names. Never pass skill contents, rationale, passwords or tokens.
 */
export async function audit(db: Db, action: string, resourceType: string, resourceId: string | null, metadata: Record<string, Value> = {}) {
  const { user, isSystem, correlationId } = context();
  await db.auditLog.create({
    data: {
      actorType: user ? 'user' : isSystem ? 'system' : 'anonymous', actorId: user?.id ?? null, actorRoles: user?.roles ?? [],
      action, resourceType, resourceId, metadataRedacted: metadata, correlationId,
    },
  });
}
