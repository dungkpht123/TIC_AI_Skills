import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { config } from '../config.ts';
import { type Prisma, PrismaClient } from '../generated/prisma/client.ts';

/** The client or a transaction of it. */
export type Db = Prisma.TransactionClient;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({ adapter: new PrismaPg({ connectionString: config.databaseUrl }) });
  }
  onModuleDestroy() {
    return this.$disconnect();
  }
}
