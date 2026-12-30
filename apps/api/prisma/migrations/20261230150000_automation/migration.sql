-- CreateEnum
CREATE TYPE "AutomationConnectionKind" AS ENUM ('orders_http', 'telegram');

-- CreateEnum
CREATE TYPE "AutomationState" AS ENUM ('off', 'running', 'paused', 'needs_check');

-- CreateEnum
CREATE TYPE "AutomationTestStatus" AS ENUM ('running', 'passed', 'failed');

-- CreateEnum
CREATE TYPE "AutomationOperationKind" AS ENUM ('design', 'publish', 'pause', 'resume');

-- CreateEnum
CREATE TYPE "AutomationOperationStatus" AS ENUM ('pending', 'running', 'done', 'failed', 'needs_check');

-- CreateTable
CREATE TABLE "automation_connections" (
    "id" UUID NOT NULL,
    "alias" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "kind" "AutomationConnectionKind" NOT NULL,
    "config" JSONB NOT NULL,
    "credential_id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_by" UUID NOT NULL,
    "shared_with" UUID[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "automation_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_workflows" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "cloud_allowed" BOOLEAN NOT NULL DEFAULT false,
    "request_key" UUID NOT NULL,
    "state" "AutomationState" NOT NULL DEFAULT 'off',
    "notice" TEXT,
    "live_revision_id" UUID,
    "n8n_workflow_id" TEXT,
    "webhook_path" UUID NOT NULL,
    "approver_id" UUID,
    "review_revision_id" UUID,
    "synced_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "automation_workflows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_revisions" (
    "id" UUID NOT NULL,
    "workflow_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "plan" JSONB NOT NULL,
    "origin" TEXT NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "automation_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_tests" (
    "id" UUID NOT NULL,
    "revision_id" UUID NOT NULL,
    "digest" TEXT NOT NULL,
    "status" "AutomationTestStatus" NOT NULL DEFAULT 'running',
    "result" JSONB,
    "error" TEXT,
    "started_by" UUID NOT NULL,
    "cleaned_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "automation_tests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_approvals" (
    "id" UUID NOT NULL,
    "revision_id" UUID NOT NULL,
    "test_id" UUID NOT NULL,
    "digest" TEXT NOT NULL,
    "approved_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "automation_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_operations" (
    "id" UUID NOT NULL,
    "workflow_id" UUID NOT NULL,
    "kind" "AutomationOperationKind" NOT NULL,
    "status" "AutomationOperationStatus" NOT NULL DEFAULT 'pending',
    "approval_id" UUID,
    "request" TEXT,
    "answer" TEXT,
    "questions" TEXT[],
    "error" TEXT,
    "requested_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "automation_operations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_executions" (
    "id" UUID NOT NULL,
    "workflow_id" UUID NOT NULL,
    "instance" TEXT NOT NULL DEFAULT 'main',
    "n8n_execution_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "failed_step" TEXT,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "stopped_at" TIMESTAMPTZ(3),

    CONSTRAINT "automation_executions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "automation_connections_alias_key" ON "automation_connections"("alias");

-- CreateIndex
CREATE UNIQUE INDEX "automation_workflows_request_key_key" ON "automation_workflows"("request_key");

-- CreateIndex
CREATE UNIQUE INDEX "automation_workflows_live_revision_id_key" ON "automation_workflows"("live_revision_id");

-- CreateIndex
CREATE UNIQUE INDEX "automation_workflows_n8n_workflow_id_key" ON "automation_workflows"("n8n_workflow_id");

-- CreateIndex
CREATE UNIQUE INDEX "automation_workflows_webhook_path_key" ON "automation_workflows"("webhook_path");

-- CreateIndex
CREATE INDEX "automation_workflows_owner_id_idx" ON "automation_workflows"("owner_id");

-- CreateIndex
CREATE INDEX "automation_workflows_approver_id_idx" ON "automation_workflows"("approver_id");

-- CreateIndex
CREATE UNIQUE INDEX "automation_revisions_workflow_id_number_key" ON "automation_revisions"("workflow_id", "number");

-- CreateIndex
CREATE INDEX "automation_tests_revision_id_idx" ON "automation_tests"("revision_id");

-- CreateIndex
CREATE UNIQUE INDEX "automation_approvals_test_id_key" ON "automation_approvals"("test_id");

-- CreateIndex
CREATE INDEX "automation_approvals_revision_id_idx" ON "automation_approvals"("revision_id");

-- CreateIndex
CREATE UNIQUE INDEX "automation_operations_approval_id_key" ON "automation_operations"("approval_id");

-- CreateIndex
CREATE INDEX "automation_operations_workflow_id_idx" ON "automation_operations"("workflow_id");

-- CreateIndex
CREATE INDEX "automation_operations_status_idx" ON "automation_operations"("status");

-- CreateIndex
CREATE INDEX "automation_executions_workflow_id_started_at_idx" ON "automation_executions"("workflow_id", "started_at");

-- CreateIndex
CREATE UNIQUE INDEX "automation_executions_instance_n8n_execution_id_key" ON "automation_executions"("instance", "n8n_execution_id");

-- AddForeignKey
ALTER TABLE "automation_connections" ADD CONSTRAINT "automation_connections_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_workflows" ADD CONSTRAINT "automation_workflows_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_workflows" ADD CONSTRAINT "automation_workflows_approver_id_fkey" FOREIGN KEY ("approver_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_workflows" ADD CONSTRAINT "automation_workflows_live_revision_id_fkey" FOREIGN KEY ("live_revision_id") REFERENCES "automation_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_revisions" ADD CONSTRAINT "automation_revisions_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "automation_workflows"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_revisions" ADD CONSTRAINT "automation_revisions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_tests" ADD CONSTRAINT "automation_tests_revision_id_fkey" FOREIGN KEY ("revision_id") REFERENCES "automation_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_tests" ADD CONSTRAINT "automation_tests_started_by_fkey" FOREIGN KEY ("started_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_approvals" ADD CONSTRAINT "automation_approvals_revision_id_fkey" FOREIGN KEY ("revision_id") REFERENCES "automation_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_approvals" ADD CONSTRAINT "automation_approvals_test_id_fkey" FOREIGN KEY ("test_id") REFERENCES "automation_tests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_approvals" ADD CONSTRAINT "automation_approvals_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_operations" ADD CONSTRAINT "automation_operations_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "automation_workflows"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_operations" ADD CONSTRAINT "automation_operations_approval_id_fkey" FOREIGN KEY ("approval_id") REFERENCES "automation_approvals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_operations" ADD CONSTRAINT "automation_operations_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_executions" ADD CONSTRAINT "automation_executions_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "automation_workflows"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- What was planned and what was approved never changes.
CREATE TRIGGER automation_revisions_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON "automation_revisions" FOR EACH STATEMENT EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER automation_approvals_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON "automation_approvals" FOR EACH STATEMENT EXECUTE FUNCTION forbid_history_change();
