import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthGuard } from './common/access.ts';
import { PrismaService } from './db/prisma.service.ts';
import { AiController } from './modules/ai/ai.controller.ts';
import { ClaudeAdapter } from './modules/ai/claude.adapter.ts';
import { ModelsService } from './modules/ai/models.service.ts';
import { OllamaAdapter } from './modules/ai/ollama.adapter.ts';
import { AuditController } from './modules/audit.controller.ts';
import { AuthController } from './modules/auth/auth.controller.ts';
import { UsersController } from './modules/auth/users.controller.ts';
import { AutomationController } from './modules/automation/automation.controller.ts';
import { ChecksService } from './modules/automation/checks.service.ts';
import { CodeRunsController } from './modules/automation/code-runs.controller.ts';
import { CodeRunsService } from './modules/automation/code-runs.service.ts';
import { ConnectionsController } from './modules/automation/connections.controller.ts';
import { DesignerService } from './modules/automation/designer.service.ts';
import { Instances } from './modules/automation/instances.ts';
import { PublisherService } from './modules/automation/publisher.service.ts';
import { TesterService } from './modules/automation/tester.service.ts';
import { WorkflowsService } from './modules/automation/workflows.service.ts';
import { CatalogController } from './modules/catalog.controller.ts';
import { GithubSourceAdapter } from './modules/imports/github.adapter.ts';
import { ImportsController } from './modules/imports/imports.controller.ts';
import { MockSourceAdapter } from './modules/imports/mock.adapter.ts';
import { SkillVersionsController } from './modules/skills/skill-versions.controller.ts';
import { SkillsController } from './modules/skills/skills.controller.ts';
import { SourcesController } from './modules/sources/sources.controller.ts';
import { RunsService } from './modules/studio/runs.service.ts';
import { StudioController } from './modules/studio/studio.controller.ts';

@Module({
  imports: [ThrottlerModule.forRoot([{ limit: 600, ttl: 60_000 }])],
  controllers: [CatalogController, AuthController, UsersController, SourcesController, ImportsController, SkillsController, SkillVersionsController, AiController, StudioController, AutomationController, ConnectionsController, CodeRunsController, AuditController],
  providers: [
    PrismaService,
    GithubSourceAdapter,
    MockSourceAdapter,
    ClaudeAdapter,
    OllamaAdapter,
    ModelsService,
    RunsService,
    Instances,
    WorkflowsService,
    TesterService,
    PublisherService,
    DesignerService,
    ChecksService,
    CodeRunsService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
