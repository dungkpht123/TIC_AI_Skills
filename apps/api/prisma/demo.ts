// One account for each role, for trying the review workflow on a developer's machine.
import { hash } from '@node-rs/argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import '../src/env.ts';
import { PrismaClient, type Role } from '../src/generated/prisma/client.ts';

const password = process.env.DEMO_PASSWORD ?? '';
if (process.env.NODE_ENV === 'production') throw new Error('Demo accounts are not allowed in production.');
if (password.length < 12) throw new Error('Set DEMO_PASSWORD (at least 12 characters).');

const accounts: [string, string, Role][] = [
  ['admin', 'Demo Library Admin', 'library_admin'], ['author', 'Demo Skill Author', 'skill_author'],
  ['license', 'Demo License Reviewer', 'license_reviewer'], ['security', 'Demo Security Reviewer', 'security_reviewer'],
  ['evaluator', 'Demo Evaluator', 'evaluator'], ['domain', 'Demo Domain Reviewer', 'domain_reviewer'],
  ['publisher', 'Demo Publisher', 'publisher'], ['consumer', 'Demo Consumer', 'consumer'], ['auditor', 'Demo Auditor', 'auditor'], ['agentadmin', 'Demo Agent Admin', 'agent_admin'],
];
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.MIGRATE_DATABASE_URL }) });
try {
  const passwordHash = await hash(password);
  const { count } = await db.user.createMany({
    skipDuplicates: true, data: accounts.map(([username, fullName, role]) => ({ username, fullName, roles: [role], passwordHash, mustChangePassword: false })),
  });
  console.log(`Demo accounts: ${count} added. Names: ${accounts.map(([username]) => username).join(', ')}. The password is DEMO_PASSWORD in apps/api/.env.`);
} finally {
  await db.$disconnect();
}
