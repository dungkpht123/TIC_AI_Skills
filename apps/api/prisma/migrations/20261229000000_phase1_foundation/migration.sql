-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('platform_owner', 'library_admin', 'skill_author', 'license_reviewer', 'security_reviewer', 'domain_reviewer', 'evaluator', 'publisher', 'agent_admin', 'consumer', 'auditor');

-- CreateEnum
CREATE TYPE "SourceType" AS ENUM ('github', 'official', 'community', 'internal');

-- CreateEnum
CREATE TYPE "TrustClass" AS ENUM ('official', 'curated', 'community', 'internal');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('unverified', 'verified', 'stale', 'blocked');

-- CreateEnum
CREATE TYPE "LifecycleState" AS ENUM ('draft', 'quarantined', 'review', 'approved', 'published', 'deprecated', 'revoked', 'rejected');

-- CreateEnum
CREATE TYPE "LicenseStatus" AS ENUM ('unknown', 'detected', 'review_required', 'approved_internal_use', 'approved_redistribution', 'restricted', 'rejected');

-- CreateEnum
CREATE TYPE "SecurityStatus" AS ENUM ('pass', 'pass_with_conditions', 'needs_manual_review', 'fail', 'not_assessed');

-- CreateEnum
CREATE TYPE "EvaluationStatus" AS ENUM ('pass', 'fail');

-- CreateEnum
CREATE TYPE "Risk" AS ENUM ('low', 'medium', 'high', 'critical');

-- CreateEnum
CREATE TYPE "Visibility" AS ENUM ('organization', 'team');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('completed', 'rejected');

-- CreateEnum
CREATE TYPE "FileRole" AS ENUM ('instructions', 'license', 'reference', 'script', 'asset', 'test', 'other');

-- CreateEnum
CREATE TYPE "ApprovalType" AS ENUM ('domain', 'publication', 'revocation');

-- CreateEnum
CREATE TYPE "ApprovalDecision" AS ENUM ('approved', 'rejected');

-- CreateEnum
CREATE TYPE "ActorType" AS ENUM ('user', 'anonymous', 'system');

-- CreateTable
CREATE TABLE "teams" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "username" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "must_change_password" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "roles" "Role"[],
    "team_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "token_hash" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("token_hash")
);

-- CreateTable
CREATE TABLE "skill_sources" (
    "id" UUID NOT NULL,
    "source_type" "SourceType" NOT NULL,
    "name" TEXT NOT NULL,
    "canonical_url" TEXT NOT NULL,
    "owner" TEXT,
    "repository" TEXT,
    "default_ref" TEXT,
    "trust_class" "TrustClass" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "last_verified_at" TIMESTAMPTZ(3),
    "verification_status" "VerificationStatus" NOT NULL DEFAULT 'unverified',
    "search_text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "skill_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_jobs" (
    "id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "submitted_by" UUID NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "adapter" TEXT NOT NULL,
    "requested_ref" TEXT NOT NULL,
    "resolved_commit_sha" TEXT,
    "source_path" TEXT NOT NULL,
    "status" "ImportStatus" NOT NULL,
    "package_digest" TEXT,
    "file_count" INTEGER NOT NULL DEFAULT 0,
    "error_report" TEXT[],
    "skill_version_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "import_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "skills" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "tags" TEXT[],
    "risk" "Risk" NOT NULL,
    "source_type" "SourceType" NOT NULL,
    "source_id" UUID,
    "owner_team_id" UUID,
    "visibility" "Visibility" NOT NULL DEFAULT 'organization',
    "current_version_id" UUID,
    "search_text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "skills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "skill_versions" (
    "id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    "version" TEXT NOT NULL,
    "lifecycle_state" "LifecycleState" NOT NULL DEFAULT 'draft',
    "canonical_digest" TEXT NOT NULL,
    "source_commit_sha" TEXT,
    "source_path" TEXT,
    "metadata_json" JSONB,
    "inspection_json" JSONB NOT NULL,
    "changelog" TEXT NOT NULL,
    "license_status" "LicenseStatus" NOT NULL DEFAULT 'unknown',
    "security_status" "SecurityStatus" NOT NULL DEFAULT 'not_assessed',
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submitted_at" TIMESTAMPTZ(3),
    "published_at" TIMESTAMPTZ(3),

    CONSTRAINT "skill_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "skill_files" (
    "id" UUID NOT NULL,
    "skill_version_id" UUID NOT NULL,
    "relative_path" TEXT NOT NULL,
    "content_digest" TEXT NOT NULL,
    "file_size" INTEGER NOT NULL,
    "media_type" TEXT NOT NULL,
    "file_role" "FileRole" NOT NULL,
    "content" TEXT NOT NULL,

    CONSTRAINT "skill_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "license_reviews" (
    "id" UUID NOT NULL,
    "skill_version_id" UUID NOT NULL,
    "spdx_identifier" TEXT,
    "evidence_json" JSONB NOT NULL,
    "internal_use_allowed" BOOLEAN NOT NULL,
    "modification_allowed" BOOLEAN NOT NULL,
    "redistribution_allowed" BOOLEAN NOT NULL,
    "attribution_required" BOOLEAN NOT NULL,
    "notice_required" BOOLEAN NOT NULL,
    "status" "LicenseStatus" NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "rationale" TEXT NOT NULL,
    "reviewed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "license_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "security_reviews" (
    "id" UUID NOT NULL,
    "skill_version_id" UUID NOT NULL,
    "findings_json" JSONB NOT NULL,
    "severity_summary" JSONB NOT NULL,
    "status" "SecurityStatus" NOT NULL,
    "conditions" TEXT,
    "reviewer_id" UUID NOT NULL,
    "rationale" TEXT NOT NULL,
    "reviewed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "security_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluations" (
    "id" UUID NOT NULL,
    "skill_version_id" UUID NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'manual',
    "score_json" JSONB NOT NULL,
    "safety_passed" BOOLEAN NOT NULL,
    "evidence" TEXT NOT NULL,
    "status" "EvaluationStatus" NOT NULL,
    "evaluator_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evaluations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approvals" (
    "id" UUID NOT NULL,
    "skill_version_id" UUID NOT NULL,
    "approval_type" "ApprovalType" NOT NULL,
    "decision" "ApprovalDecision" NOT NULL,
    "digest" TEXT NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "rationale" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_type" "ActorType" NOT NULL,
    "actor_id" UUID,
    "actor_roles" "Role"[],
    "action" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_id" TEXT,
    "metadata_redacted" JSONB NOT NULL,
    "correlation_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "teams_name_key" ON "teams"("name");

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "skill_sources_canonical_url_key" ON "skill_sources"("canonical_url");

-- CreateIndex
CREATE UNIQUE INDEX "import_jobs_skill_version_id_key" ON "import_jobs"("skill_version_id");

-- CreateIndex
CREATE INDEX "import_jobs_source_id_idx" ON "import_jobs"("source_id");

-- CreateIndex
CREATE UNIQUE INDEX "import_jobs_submitted_by_idempotency_key_key" ON "import_jobs"("submitted_by", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "skills_slug_key" ON "skills"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "skills_current_version_id_key" ON "skills"("current_version_id");

-- CreateIndex
CREATE INDEX "skills_domain_idx" ON "skills"("domain");

-- CreateIndex
CREATE INDEX "skills_source_id_idx" ON "skills"("source_id");

-- CreateIndex
CREATE INDEX "skill_versions_lifecycle_state_idx" ON "skill_versions"("lifecycle_state");

-- CreateIndex
CREATE UNIQUE INDEX "skill_versions_skill_id_version_key" ON "skill_versions"("skill_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "skill_versions_canonical_digest_skill_id_key" ON "skill_versions"("canonical_digest", "skill_id");

-- CreateIndex
CREATE UNIQUE INDEX "skill_files_skill_version_id_relative_path_key" ON "skill_files"("skill_version_id", "relative_path");

-- CreateIndex
CREATE INDEX "license_reviews_skill_version_id_id_idx" ON "license_reviews"("skill_version_id", "id");

-- CreateIndex
CREATE INDEX "security_reviews_skill_version_id_id_idx" ON "security_reviews"("skill_version_id", "id");

-- CreateIndex
CREATE INDEX "evaluations_skill_version_id_id_idx" ON "evaluations"("skill_version_id", "id");

-- CreateIndex
CREATE INDEX "approvals_skill_version_id_id_idx" ON "approvals"("skill_version_id", "id");

-- CreateIndex
CREATE INDEX "audit_logs_resource_type_resource_id_idx" ON "audit_logs"("resource_type", "resource_id");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_idx" ON "audit_logs"("actor_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "skill_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_submitted_by_fkey" FOREIGN KEY ("submitted_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_skill_version_id_fkey" FOREIGN KEY ("skill_version_id") REFERENCES "skill_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skills" ADD CONSTRAINT "skills_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "skill_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skills" ADD CONSTRAINT "skills_owner_team_id_fkey" FOREIGN KEY ("owner_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skills" ADD CONSTRAINT "skills_current_version_id_fkey" FOREIGN KEY ("current_version_id") REFERENCES "skill_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skill_versions" ADD CONSTRAINT "skill_versions_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skill_versions" ADD CONSTRAINT "skill_versions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skill_files" ADD CONSTRAINT "skill_files_skill_version_id_fkey" FOREIGN KEY ("skill_version_id") REFERENCES "skill_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "license_reviews" ADD CONSTRAINT "license_reviews_skill_version_id_fkey" FOREIGN KEY ("skill_version_id") REFERENCES "skill_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "license_reviews" ADD CONSTRAINT "license_reviews_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_reviews" ADD CONSTRAINT "security_reviews_skill_version_id_fkey" FOREIGN KEY ("skill_version_id") REFERENCES "skill_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_reviews" ADD CONSTRAINT "security_reviews_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_skill_version_id_fkey" FOREIGN KEY ("skill_version_id") REFERENCES "skill_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_evaluator_id_fkey" FOREIGN KEY ("evaluator_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_skill_version_id_fkey" FOREIGN KEY ("skill_version_id") REFERENCES "skill_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Rules the API must not be able to break, even with a bug.
-- ---------------------------------------------------------------------------

ALTER TABLE "skills" ADD CONSTRAINT "skills_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE "skill_versions" ADD CONSTRAINT "skill_versions_version_format" CHECK ("version" ~ '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$');
ALTER TABLE "skill_versions" ADD CONSTRAINT "skill_versions_commit_format" CHECK ("source_commit_sha" ~ '^[0-9a-f]{40}$');
ALTER TABLE "skill_sources" ADD CONSTRAINT "skill_sources_verified_has_date" CHECK ("verification_status" <> 'verified' OR "last_verified_at" IS NOT NULL);

-- GitHub ignores case, so the same repository must not be registered twice in different case.
CREATE UNIQUE INDEX "skill_sources_url_any_case" ON "skill_sources" (lower("canonical_url"));

-- History is append-only.
CREATE FUNCTION forbid_history_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END $$;

CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON "audit_logs" FOR EACH STATEMENT EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER license_reviews_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON "license_reviews" FOR EACH STATEMENT EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER security_reviews_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON "security_reviews" FOR EACH STATEMENT EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER evaluations_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON "evaluations" FOR EACH STATEMENT EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER approvals_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON "approvals" FOR EACH STATEMENT EXECUTE FUNCTION forbid_history_change();

-- Files can change only while their version is a draft.
CREATE FUNCTION guard_skill_files() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.skill_version_id ELSE NEW.skill_version_id END;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'skill_files rows are replaced, never updated';
  END IF;
  IF (SELECT lifecycle_state FROM skill_versions WHERE id = target) <> 'draft' THEN
    RAISE EXCEPTION 'The content of a submitted skill version is immutable';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER skill_files_guard BEFORE INSERT OR UPDATE OR DELETE ON "skill_files" FOR EACH ROW EXECUTE FUNCTION guard_skill_files();

-- A version starts as a draft, freezes when it leaves draft, and is published only through the gates.
CREATE FUNCTION guard_skill_versions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.lifecycle_state <> 'draft' THEN
      RAISE EXCEPTION 'A skill version starts as a draft';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Skill versions are kept';
  END IF;

  IF OLD.lifecycle_state <> 'draft' AND (
    NEW.lifecycle_state = 'draft'
    OR (NEW.skill_id, NEW.version, NEW.canonical_digest, NEW.changelog, NEW.created_by, NEW.metadata_json, NEW.inspection_json)
       IS DISTINCT FROM
       (OLD.skill_id, OLD.version, OLD.canonical_digest, OLD.changelog, OLD.created_by, OLD.metadata_json, OLD.inspection_json)
    OR (NEW.source_commit_sha, NEW.source_path) IS DISTINCT FROM (OLD.source_commit_sha, OLD.source_path)
  ) THEN
    RAISE EXCEPTION 'A submitted skill version is immutable';
  END IF;

  IF OLD.lifecycle_state IN ('revoked', 'rejected') AND NEW.lifecycle_state <> OLD.lifecycle_state THEN
    RAISE EXCEPTION 'A % skill version cannot come back', OLD.lifecycle_state;
  END IF;

  IF NEW.lifecycle_state = 'published' AND OLD.lifecycle_state <> 'published' THEN
    IF OLD.lifecycle_state <> 'approved'
      OR (NEW.source_commit_sha IS NULL AND (SELECT source_type FROM skills WHERE id = NEW.skill_id) <> 'internal')
      OR NOT COALESCE((SELECT status IN ('approved_internal_use', 'approved_redistribution') AND internal_use_allowed
                       FROM license_reviews WHERE skill_version_id = NEW.id ORDER BY id DESC LIMIT 1), false)
      OR NOT COALESCE((SELECT status IN ('pass', 'pass_with_conditions')
                       FROM security_reviews WHERE skill_version_id = NEW.id ORDER BY id DESC LIMIT 1), false)
      OR NOT COALESCE((SELECT status = 'pass'
                       FROM evaluations WHERE skill_version_id = NEW.id ORDER BY id DESC LIMIT 1), false)
      OR NOT COALESCE((SELECT decision = 'approved' AND digest = NEW.canonical_digest
                       FROM approvals WHERE skill_version_id = NEW.id AND approval_type = 'domain' ORDER BY id DESC LIMIT 1), false)
    THEN
      RAISE EXCEPTION 'Publication gates are not complete';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER skill_versions_guard BEFORE INSERT OR UPDATE OR DELETE ON "skill_versions" FOR EACH ROW EXECUTE FUNCTION guard_skill_versions();
