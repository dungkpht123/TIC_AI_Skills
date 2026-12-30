-- CreateEnum
CREATE TYPE "AutomationCodeTrigger" AS ENUM ('button', 'webhook', 'commit');

-- CreateEnum
CREATE TYPE "AutomationCodeStatus" AS ENUM ('running', 'review', 'passed', 'failed', 'cancelled');

-- AlterTable
ALTER TABLE "automation_workflows" ADD COLUMN     "hook_key_hash" TEXT;

-- CreateTable
CREATE TABLE "automation_code_runs" (
    "id" UUID NOT NULL,
    "workflow_id" UUID NOT NULL,
    "revision_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "started_by" UUID NOT NULL,
    "request_key" UUID,
    "trigger" "AutomationCodeTrigger" NOT NULL,
    "request" TEXT NOT NULL,
    "commit" TEXT,
    "status" "AutomationCodeStatus" NOT NULL DEFAULT 'running',
    "token_hash" TEXT NOT NULL,
    "step" TEXT,
    "step_status" TEXT,
    "checks_ok" BOOLEAN,
    "fixes" INTEGER NOT NULL DEFAULT 0,
    "studio_run_id" UUID,
    "error" TEXT,
    "seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "automation_code_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_checks" (
    "id" UUID NOT NULL,
    "code_run_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "output" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "automation_checks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "automation_code_runs_request_key_key" ON "automation_code_runs"("request_key");

-- CreateIndex
CREATE INDEX "automation_code_runs_workflow_id_idx" ON "automation_code_runs"("workflow_id");

-- CreateIndex
CREATE INDEX "automation_code_runs_project_id_status_idx" ON "automation_code_runs"("project_id", "status");

-- CreateIndex
CREATE INDEX "automation_checks_code_run_id_idx" ON "automation_checks"("code_run_id");

-- AddForeignKey
ALTER TABLE "automation_code_runs" ADD CONSTRAINT "automation_code_runs_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "automation_workflows"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_code_runs" ADD CONSTRAINT "automation_code_runs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "studio_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_checks" ADD CONSTRAINT "automation_checks_code_run_id_fkey" FOREIGN KEY ("code_run_id") REFERENCES "automation_code_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

