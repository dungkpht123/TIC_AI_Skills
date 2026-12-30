import { readFileSync } from 'node:fs';
import { Controller, Get } from '@nestjs/common';
import { Public, SignedIn } from '../common/access.ts';
import { rule } from '../common/errors.ts';
import { repositoryRoot } from '../config.ts';
import { PrismaService } from '../db/prisma.service.ts';

interface Domain { id: string; label: string; subdomains: string[] }
export const domains = JSON.parse(readFileSync(new URL('catalog/domains.json', repositoryRoot), 'utf8')) as Domain[];
const template = readFileSync(new URL('templates/skill-template/SKILL.md', repositoryRoot), 'utf8');
export const checkDomain = (id: string) => void (domains.some((domain) => domain.id === id) || rule('Lĩnh vực không có trong danh mục.'));

@Controller()
export class CatalogController {
  constructor(private readonly db: PrismaService) {}

  @Get('health') @Public()
  async health() {
    await this.db.$queryRaw`SELECT 1`;
    return { status: 'ok' };
  }

  @Get('catalog/domains') @SignedIn()
  domains() {
    return domains;
  }

  @Get('catalog/template') @SignedIn()
  template() {
    return { skillMd: template };
  }
}
