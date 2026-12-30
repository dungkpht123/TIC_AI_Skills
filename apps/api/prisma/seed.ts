// Runs after every migration. Adds what is missing and never changes a row that exists.
import { readFileSync } from 'node:fs';
import { hash } from '@node-rs/argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import '../src/env.ts';
import { searchable } from '../src/common/search.ts';
import { PrismaClient, type SourceType, type TrustClass } from '../src/generated/prisma/client.ts';

interface SeedSource { sourceType: SourceType; name: string; canonicalUrl: string; owner: string; repository: string; trustClass: TrustClass; notes?: string }

interface AiSeed {
  providers: { slug: string; name: string; vendor: string; description: string; hosting: 'cloud' | 'local'; models: { name: string; modelIdentifier?: string }[] }[];
  agents: { slug: string; name: string }[];
}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.MIGRATE_DATABASE_URL }) });
try {
  // Metadata only. Nothing is downloaded, and every source starts as unverified whatever the file says.
  const sources = JSON.parse(readFileSync(new URL('../../../catalog/seed-sources.json', import.meta.url), 'utf8')) as SeedSource[];
  const { count } = await db.skillSource.createMany({
    skipDuplicates: true,
    data: sources.map(({ sourceType, name, canonicalUrl, owner, repository, trustClass, notes }) =>
      ({ sourceType, name, canonicalUrl, owner, repository, trustClass, notes, searchText: searchable(name, canonicalUrl, notes) })),
  });
  console.log(`Sources: ${count} added, ${sources.length - count} already there.`);

  // Names only. Every provider starts switched off and no agent has a model until a person decides.
  const ai = JSON.parse(readFileSync(new URL('../../../catalog/ai-providers.json', import.meta.url), 'utf8')) as AiSeed;
  for (const { models, ...provider } of ai.providers) {
    if (await db.aiProvider.findUnique({ where: { slug: provider.slug } })) continue;
    await db.aiProvider.create({ data: { ...provider, models: { create: models } } });
  }
  await db.aiAgent.createMany({ data: ai.agents, skipDuplicates: true });

  if ((await db.user.count()) === 0) {
    const { OWNER_USERNAME: username, OWNER_PASSWORD: password } = process.env;
    if (!username || !password || password.length < 12) throw new Error('Set OWNER_USERNAME and OWNER_PASSWORD (at least 12 characters) to create the first Platform Owner.');
    await db.user.create({ data: { username: username.toLowerCase(), fullName: 'Platform Owner', passwordHash: await hash(password), roles: ['platform_owner'] } });
    console.log(`Platform Owner "${username}" created. The password must be changed at the first sign-in.`);
  }
} finally {
  await db.$disconnect();
}
