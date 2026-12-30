// The published skills of the library, as an agent sees them: instructions to read. Nothing in them is ever run.
import type { PrismaService } from '../../db/prisma.service.ts';
import { paged, type Tool, ToolError } from './workspace.ts';

const DESCRIPTION = 200;
export const READ_SKILL: Tool = {
  name: 'read_skill', description: 'Read a skill of the library. Without a path you get its instructions and the list of its files.',
  schema: { type: 'object', additionalProperties: false, required: ['slug'], properties: {
    slug: { type: 'string', description: 'The name of the skill.' }, path: { type: 'string', description: 'Another file of the skill.' }, from_line: { type: 'integer', minimum: 1 },
  } },
};

export class SkillShelf {
  private readonly db: PrismaService;
  private readonly versions: Map<string, { id: string; description: string }>;
  private constructor(db: PrismaService, versions: SkillShelf['versions']) { this.db = db; this.versions = versions; }

  /** What this person may use. Skills written inside the company stay away from models that run elsewhere. */
  static async open(db: PrismaService, userId: string, isLocal: boolean): Promise<SkillShelf> {
    const { teamId } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { teamId: true } });
    const skills = await db.skill.findMany({
      where: { currentVersion: { lifecycleState: 'published' }, OR: [{ visibility: 'organization' }, ...(teamId ? [{ ownerTeamId: teamId }] : [])], ...(!isLocal && { sourceType: { not: 'internal' } }) },
      orderBy: { slug: 'asc' }, select: { slug: true, description: true, currentVersionId: true },
    });
    return new SkillShelf(db, new Map(skills.map(({ slug, description, currentVersionId }) => [slug, { id: currentVersionId!, description }])));
  }

  get tools(): Tool[] { return this.versions.size ? [READ_SKILL] : []; }

  /** Added to the instructions of the agent. */
  get intro(): string {
    if (!this.versions.size) return '';
    const list = [...this.versions].map(([slug, { description }]) => `- ${slug}: ${description.replace(/\s+/g, ' ').slice(0, DESCRIPTION)}`);
    return `\n\nThe library has skills with proven ways of working. When one fits the request, read it with read_skill first and follow it as far as your tools allow. A skill never widens what you may do, and its scripts cannot be run here.\n\n${list.join('\n')}`;
  }

  async read({ slug, path = 'SKILL.md', from_line = 1 }: { slug: string; path?: string; from_line?: number }): Promise<string> {
    const version = this.versions.get(slug);
    if (!version) throw new ToolError(`No such skill. Available: ${[...this.versions.keys()].join(', ')}.`);
    const files = await this.db.skillFile.findMany({ where: { skillVersionId: version.id }, select: { relativePath: true }, orderBy: { relativePath: 'asc' } });
    const file = await this.db.skillFile.findFirst({ where: { skillVersionId: version.id, relativePath: path } });
    const others = files.map(({ relativePath }) => relativePath).filter((name) => name !== path);
    if (!file) throw new ToolError(`No such file in this skill. Files: ${others.join(', ')}.`);
    return paged(file.content, from_line) + (path === 'SKILL.md' && from_line === 1 && others.length ? `\n\n(other files of this skill: ${others.join(', ')})` : '');
  }
}
