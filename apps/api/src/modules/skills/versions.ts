// Shared steps for creating skill versions and moving them through their life.
import { can, isSoloAdmin } from '../../common/access.ts';
import { currentUser } from '../../common/context.ts';
import { fail, found, rule } from '../../common/errors.ts';
import type { Db } from '../../db/prisma.service.ts';
import type { LifecycleState, Prisma, Skill, SkillSource, SkillVersion } from '../../generated/prisma/client.ts';
import { compareVersions, describeFiles, type PackageFile, type PackageKind, packageDigest } from './content.ts';
import { inspect } from './inspector.ts';

const newestFirst = { orderBy: { id: 'desc' } } as const;
const person = { select: { id: true, username: true, fullName: true } } as const;
export const withReviews = {
  skill: { include: { source: true } },
  createdBy: person,
  files: { orderBy: { relativePath: 'asc' } },
  licenseReviews: { ...newestFirst, include: { reviewer: person } },
  securityReviews: { ...newestFirst, include: { reviewer: person } },
  evaluations: { ...newestFirst, include: { evaluator: person } },
  approvals: { ...newestFirst, include: { reviewer: person } },
} satisfies Prisma.SkillVersionInclude;
export type FullVersion = Prisma.SkillVersionGetPayload<{ include: typeof withReviews }>;

/** What the signed-in person may see. Everything outside of this answers 404. */
export function visibleSkills(): Prisma.SkillWhereInput {
  const user = currentUser();
  if (can(user, 'skill.read_all')) return {};
  return {
    OR: [
      { versions: { some: { createdById: user.id } } },
      {
        currentVersion: { lifecycleState: 'published' },
        OR: [{ visibility: 'organization' }, ...(user.teamId ? [{ ownerTeamId: user.teamId }] : [])],
      },
    ],
  };
}
export function visibleVersions(): Prisma.SkillVersionWhereInput {
  const user = currentUser();
  return can(user, 'skill.read_all') ? {} : { OR: [{ createdById: user.id }, { lifecycleState: 'published' }] };
}

export const kindOf = (skill: Pick<Skill, 'sourceType'>): PackageKind => (skill.sourceType === 'internal' ? 'internal' : 'imported');

/** Locks the row until the transaction ends, so two decisions about one version cannot cross. */
export async function lockVersion(tx: Db, id: string): Promise<FullVersion> {
  await tx.$queryRaw`SELECT id FROM skill_versions WHERE id = ${id}::uuid FOR UPDATE`;
  return found(await tx.skillVersion.findUnique({ where: { id }, include: withReviews }));
}

export function needState(version: SkillVersion, ...states: LifecycleState[]) {
  if (!states.includes(version.lifecycleState)) fail(409, 'STATE_CHANGED', 'Thao tác không hợp lệ ở trạng thái hiện tại của version. Vui lòng tải lại trang.', { state: version.lifecycleState });
}

/** Nobody decides about content they brought in themselves, whatever roles they hold. */
export function needIndependence(version: SkillVersion) {
  if (version.createdById === currentUser().id && !isSoloAdmin(currentUser())) fail(403, 'SEPARATION_OF_DUTIES', 'Bạn là người tạo version này nên không được đánh giá, duyệt hay phát hành nó.');
}

export async function addVersion(
  tx: Db, skill: Pick<Skill, 'id'>, data: { version: string; changelog: string; sourceCommitSha?: string | null; sourcePath?: string | null }, files: PackageFile[],
) {
  const described = describeFiles(files);
  const created = await tx.skillVersion.create({
    data: { ...data, skillId: skill.id, createdById: currentUser().id, canonicalDigest: packageDigest(described), inspectionJson: inspect(files) as object },
  });
  await tx.skillFile.createMany({ data: described.map((file) => ({ ...file, skillVersionId: created.id })) });
  await syncCurrentVersion(tx, skill.id);
  return created;
}

export async function highestVersion(tx: Db, skillId: string): Promise<string | null> {
  const rows = await tx.skillVersion.findMany({ where: { skillId }, select: { version: true } });
  return rows.map((row) => row.version).sort(compareVersions).at(-1) ?? null;
}
export async function needHigherVersion(tx: Db, skillId: string, version: string) {
  const highest = await highestVersion(tx, skillId);
  if (highest && compareVersions(version, highest) <= 0) rule(`Version mới phải cao hơn ${highest}.`, 'VERSION_TOO_LOW');
}

/** The catalog shows the highest published version, otherwise the highest version. */
export async function syncCurrentVersion(tx: Db, skillId: string) {
  const versions = await tx.skillVersion.findMany({ where: { skillId }, select: { id: true, version: true, lifecycleState: true } });
  versions.sort((a, b) => Number(b.lifecycleState === 'published') - Number(a.lifecycleState === 'published') || compareVersions(b.version, a.version));
  await tx.skill.update({ where: { id: skillId }, data: { currentVersionId: versions[0]?.id ?? null } });
}

/** The metadata.json of schemas/skill-metadata.schema.json, as it is when the content freezes. Unknown fields are left out. */
export function buildMetadata({ skill, ...version }: SkillVersion & { skill: Skill & { source: SkillSource | null } }) {
  return {
    schemaVersion: '1.0', skillId: skill.slug, displayName: skill.displayName, description: skill.description, domain: skill.domain, tags: skill.tags, risk: skill.risk,
    source: {
      type: skill.sourceType, digest: version.canonicalDigest,
      ...(skill.source && { url: skill.source.canonicalUrl }), ...(skill.source?.repository && { repository: skill.source.repository }),
      ...(version.sourcePath && { path: version.sourcePath }), ...(version.sourceCommitSha && { commitSha: version.sourceCommitSha }),
    },
    license: { status: 'unknown' },
    compatibility: ['claude', 'codex', 'cursor'].map((agent) => ({ agent, status: 'not_tested' })),
    evaluation: { status: 'not_assessed' }, lifecycle: 'review', createdAt: version.createdAt.toISOString(), updatedAt: new Date().toISOString(),
  };
}
