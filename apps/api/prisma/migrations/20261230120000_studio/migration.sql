-- CreateEnum
CREATE TYPE "StudioRunStatus" AS ENUM ('running', 'completed', 'failed', 'cancelled');

-- CreateEnum
CREATE TYPE "StudioDecision" AS ENUM ('proposed', 'accepted', 'rejected');

-- CreateTable
CREATE TABLE "studio_projects" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "cloud_allowed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "studio_projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "studio_files" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "path" TEXT NOT NULL,
    "disk_content" TEXT,
    "content" TEXT,

    CONSTRAINT "studio_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "studio_runs" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "started_by" UUID NOT NULL,
    "agent_slug" TEXT NOT NULL,
    "model_identifier" TEXT NOT NULL,
    "request" TEXT NOT NULL,
    "status" "StudioRunStatus" NOT NULL DEFAULT 'running',
    "steps" TEXT[],
    "answer" TEXT,
    "error" TEXT,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "studio_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "studio_changes" (
    "id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "path" TEXT NOT NULL,
    "before" TEXT,
    "after" TEXT,
    "decision" "StudioDecision" NOT NULL DEFAULT 'proposed',

    CONSTRAINT "studio_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "studio_projects_owner_id_idx" ON "studio_projects"("owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "studio_files_project_id_path_key" ON "studio_files"("project_id", "path");

-- CreateIndex
CREATE INDEX "studio_runs_project_id_idx" ON "studio_runs"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "studio_changes_run_id_path_key" ON "studio_changes"("run_id", "path");

-- AddForeignKey
ALTER TABLE "studio_projects" ADD CONSTRAINT "studio_projects_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studio_files" ADD CONSTRAINT "studio_files_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "studio_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studio_runs" ADD CONSTRAINT "studio_runs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "studio_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studio_runs" ADD CONSTRAINT "studio_runs_started_by_fkey" FOREIGN KEY ("started_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studio_changes" ADD CONSTRAINT "studio_changes_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "studio_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

