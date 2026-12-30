// Accepting puts a change into the copy. Rejecting an accepted change takes it out again.
import { isSoloAdmin } from '../../common/access.ts';
import { audit } from '../../db/audit.ts';
import type { Db } from '../../db/prisma.service.ts';
import type { StudioChange, StudioProject } from '../../generated/prisma/client.ts';

/** Without a choice of the owner, only the one admin who has every right is spared the click. */
export async function acceptsAlone(db: Db, { autoAccept, ownerId }: Pick<StudioProject, 'autoAccept' | 'ownerId'>): Promise<boolean> {
  return autoAccept ?? isSoloAdmin(await db.user.findUniqueOrThrow({ where: { id: ownerId }, select: { roles: true } }));
}

/** False when the file is no longer as the agent read it. The project must be locked. */
export async function decide(tx: Db, projectId: string, { id, path, before, after, decision }: StudioChange, accept: boolean, isAutomatic = false): Promise<boolean> {
  if (accept !== (decision === 'accepted')) {
    const [from, to] = accept ? [before, after] : [after, before];
    const key = { projectId_path: { projectId, path } };
    const row = await tx.studioFile.findUnique({ where: key });
    if ((row?.content ?? null) !== from) return false;
    if (row && to === null && row.diskContent === null) await tx.studioFile.delete({ where: key });
    else await tx.studioFile.upsert({ where: key, create: { projectId, path, content: to }, update: { content: to } });
  }
  const next = accept ? 'accepted' : 'rejected';
  await tx.studioChange.update({ where: { id }, data: { decision: next } });
  await audit(tx, `studio_change.${next}`, 'studio_change', id, { projectId, ...(isAutomatic && { automatic: true }) });
  return true;
}

/** Accepts what a run proposes. Returns how many changes still wait for the owner. */
export async function acceptAll(tx: Db, projectId: string, runId: string): Promise<number> {
  let waiting = 0;
  for (const change of await tx.studioChange.findMany({ where: { runId, decision: 'proposed' }, orderBy: { path: 'asc' } })) if (!(await decide(tx, projectId, change, true, true))) waiting++;
  return waiting;
}
