import { defineConfig } from 'prisma/config';
import './src/env.ts';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: process.env.MIGRATE_DATABASE_URL ? { url: process.env.MIGRATE_DATABASE_URL } : undefined,
});
