// Accepting puts a change into the copy. Rejecting an accepted change takes it out again.
import { isSoloAdmin } from '../../common/access.ts';
import { audit } from '../../db/audit.ts';
import type { Db } from '../../db/prisma.service.ts';
import type { StudioChange, StudioProject } from '../../generated/prisma/client.ts';
import type { Change } from './workspace.ts';

/** Without a choice of the owner, only the one admin who has every right is spared the click. */
export async function acceptsAlone(db: Db, { autoAccept, ownerId }: Pick<StudioProject, 'autoAccept' | 'ownerId'>): Promise<boolean> {
  return autoAccept ?? isSoloAdmin(await db.user.findUniqueOrThrow({ where: { id: ownerId }, select: { roles: true } }));
}

/** Changes one file of the copy. False when it no longer holds `from`. */
async function replace(tx: Db, projectId: string, path: string, from: string | null, to: string | null): Promise<boolean> {
  const key = { projectId_path: { projectId, path } };
  const row = await tx.studioFile.findUnique({ where: key });
  if ((row?.content ?? null) !== from) return false;
  if (row && to === null && row.diskContent === null) await tx.studioFile.delete({ where: key });
  else if (row || to !== null) await tx.studioFile.upsert({ where: key, create: { projectId, path, content: to }, update: { content: to } });
  return true;
}

/** False when the file is no longer as the agent read it. The project must be locked. */
export async function decide(tx: Db, projectId: string, { id, path, before, after, decision }: StudioChange, accept: boolean, isAutomatic = false): Promise<boolean> {
  if (accept !== (decision === 'accepted')) {
    if (!(await replace(tx, projectId, path, ...(accept ? [before, after] as const : [after, before] as const)))) return false;
  }
  const next = accept ? 'accepted' : 'rejected';
  await tx.studioChange.update({ where: { id }, data: { decision: next } });
  await audit(tx, `studio_change.${next}`, 'studio_change', id, { projectId, ...(isAutomatic && { automatic: true }) });
  return true;
}

/** Keeps the newest state of one file of a run, which may have been kept before. The project must be locked. */
export async function keep(tx: Db, projectId: string, runId: string, { path, before, after }: Change, accept: boolean): Promise<void> {
  const old = await tx.studioChange.findFirst({ where: { runId, path } });
  const wasIn = old?.decision === 'accepted';
  if (old && old.after === after && (wasIn || !accept)) return;
  const isIn = (wasIn || accept) && (await replace(tx, projectId, path, wasIn ? old.after : before, accept ? after : before)) && accept;
  // The agent took its change back.
  if (before === after) { if (old) await tx.studioChange.delete({ where: { id: old.id } }); return; }
  const data = { after, decision: isIn ? 'accepted' : 'proposed' } as const;
  const { id } = old ? await tx.studioChange.update({ where: { id: old.id }, data }) : await tx.studioChange.create({ data: { ...data, runId, path, before } });
  if (isIn && !wasIn) await audit(tx, 'studio_change.accepted', 'studio_change', id, { projectId, automatic: true });
}

/** Accepts what a run proposes. Returns how many changes still wait for the owner. */
export async function acceptAll(tx: Db, projectId: string, runId: string): Promise<number> {
  let waiting = 0;
  for (const change of await tx.studioChange.findMany({ where: { runId, decision: 'proposed' }, orderBy: { path: 'asc' } })) if (!(await decide(tx, projectId, change, true, true))) waiting++;
  return waiting;
}
